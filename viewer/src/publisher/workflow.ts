import {
  planApprovalGroups,
  type HandoffResource,
  type PublicationState,
} from "./handoff.ts";

import { outcomeUnknown, toBridgeError } from "../bridgeError.ts";
import { siteListing } from "../../../lib/qdn-listing.js";

export interface ResourceState {
  status: PublicationState;
  reason: string;
  txSignature: string | null;
  updatedAt: string;
  submittedAt?: string | null;
  confirmedAt?: string | null;
  writeAttempted?: boolean;
  /** When the upload that ended at `submittedAt` was handed to Hub. */
  attemptStartedAt?: string | null;
  /** What Hub said about this item when it could not publish it. */
  hubError?: string | null;
  verification?: Record<string, unknown> | null;
}
export interface Probe {
  presence: "new" | "matching" | "different" | "waiting" | "unknown";
  reason: string;
  verification?: Record<string, unknown> | null;
}
export interface Progress {
  phase: string;
  done: number;
  total: number;
  detail: string;
}

export function selectWithDependencies(
  resources: HandoffResource[],
  selected: Set<string>,
  id: string,
  checked: boolean,
): Set<string> {
  const next = new Set(selected);
  if (checked) {
    const byId = new Map(resources.map((r) => [r.id, r]));
    const add = (key: string) => {
      if (next.has(key)) return;
      const r = byId.get(key);
      if (!r) throw new Error("Missing dependency: " + key);
      r.dependsOn.forEach(add);
      next.add(key);
    };
    add(id);
  } else {
    next.delete(id);
    let changed = true;
    while (changed) {
      changed = false;
      for (const r of resources)
        if (next.has(r.id) && r.dependsOn.some((dep) => !next.has(dep))) {
          next.delete(r.id);
          changed = true;
        }
    }
  }
  return next;
}

export function needsReconciliation(state?: ResourceState): boolean {
  if (!state || state.status === "declined") return false;
  return (
    state.writeAttempted === true ||
    Boolean(state.txSignature) ||
    ["submitted", "pending_confirmation", "ambiguous"].includes(state.status) ||
    (state.status === "blocked" &&
      /earlier attempt|reconcile|ambiguous writes/i.test(state.reason))
  );
}

export function validateSelection(
  resources: HandoffResource[],
  selected: Set<string>,
) {
  const byId = new Map(resources.map((r) => [r.id, r]));
  for (const id of selected) {
    const r = byId.get(id);
    if (!r)
      throw new Error(
        "The saved selection does not match this package. Select the resources again.",
      );
    if (r.dependsOn.some((dep) => !selected.has(dep)))
      throw new Error(
        "A required resource is not selected. Select its dependencies or use Select all.",
      );
  }
}

// Partial results must retain per-resource errors; response order is usable
// only for a complete success array. A truncated array is never success proof.
export function submissionResults(
  resources: HandoffResource[],
  response: unknown,
  error?: unknown,
): ResourceState[] {
  const at = new Date().toISOString();
  const record =
    response && typeof response === "object"
      ? (response as Record<string, unknown>)
      : {};
  const details =
    record.error && typeof record.error === "object"
      ? (record.error as Record<string, unknown>)
      : {};
  const failures = Array.isArray(details.unsuccessfulPublishes)
    ? (details.unsuccessfulPublishes as Array<Record<string, unknown>>)
    : [];
  const full = Array.isArray(response) && response.length === resources.length;
  return resources.map((r, index) => {
    const failure = failures.find(
      (f) =>
        f.identifier === r.identifier &&
        f.service === r.service &&
        (!f.name || f.name === r.name),
    );
    const entry = full
      ? (response[index] as Record<string, unknown> | undefined)
      : undefined;
    const reason = error
      ? toBridgeError(error).message
      : failure
        ? String(failure.reason || "Hub could not publish this item.")
        : "";
    // Hub answers in the user's language, so the words of a refusal cannot be
    // recognized. That nothing was published can be: see outcomeUnknown.
    const refused = Boolean(error) && !outcomeUnknown(error);
    return {
      status: refused
        ? "declined"
        : entry && typeof entry.signature === "string"
          ? "submitted"
          : "pending_confirmation",
      reason: refused
        ? "Hub did not publish this item: " + reason
        : reason || "Request returned. Checking the exact published content…",
      txSignature:
        typeof entry?.signature === "string" ? entry.signature : null,
      updatedAt: at,
      submittedAt: refused ? null : at,
      writeAttempted: !refused,
      hubError: failure ? reason : null,
    };
  });
}

export interface RunOptions {
  resources: HandoffResource[];
  selected: Set<string>;
  states: Record<string, ResourceState>;
  allowUpdates: boolean;
  probe: (r: HandoffResource) => Promise<Probe>;
  /**
   * One cheap listing of what already exists under the target name. Items it
   * reports as "new" skip the per-item probe. Returning null falls back to
   * probing every item.
   */
  survey?: (resources: HandoffResource[]) => Promise<Map<string, Probe> | null>;
  /**
   * Addresses (see ledgerKey) this account published to since a moment,
   * confirmed or not. Null when the node cannot tell.
   */
  ledger?: (sinceMs: number) => Promise<Set<string> | null>;
  submit: (batch: HandoffResource[]) => Promise<unknown>;
  verifyAccount: () => Promise<void>;
  save: (states: Record<string, ResourceState>) => void;
  progress: (p: Progress) => void;
  readOnly?: boolean;
  waitMs?: number;
  verificationBudgetMs?: number;
  wait?: (ms: number) => Promise<void>;
  concurrency?: number;
  maxGroup?: number;
}

const MINUTE = 60_000;

/** The service is left out: it is a number in transactions. */
export function ledgerKey(name: string, identifier: string): string {
  return name + "|" + identifier;
}

/**
 * When an upload without a result may be judged lost if the account has no
 * transaction for it. An item that Hub reported as failed is settled quickly.
 * Without such a report Hub may still be uploading, and a signed transaction
 * stays valid for a day.
 */
export function settlesAt(state: ResourceState): number {
  const sent = Date.parse(state.submittedAt || "");
  if (!Number.isFinite(sent)) return Infinity;
  if (state.txSignature) return sent + 25 * 60 * MINUTE;
  return sent + (state.hubError ? 10 : 120) * MINUTE;
}

/** Items whose earlier upload never became a transaction. */
async function lostUploads(
  o: RunOptions,
  candidates: HandoffResource[],
): Promise<Set<string>> {
  const now = Date.now();
  const due = candidates.filter((r) => settlesAt(o.states[r.id]) <= now);
  if (!due.length || !o.ledger) return new Set();
  // Sessions of older versions stored only the end of the upload.
  const since = (r: HandoffResource) => {
    const state = o.states[r.id];
    return state.attemptStartedAt
      ? Date.parse(state.attemptStartedAt) - 5 * MINUTE
      : Date.parse(state.submittedAt!) - 180 * MINUTE;
  };
  try {
    const known = await o.ledger(Math.min(...due.map(since)));
    if (!known) return new Set();
    return new Set(
      due
        .filter((r) => !known.has(ledgerKey(r.name, r.identifier)))
        .map((r) => r.id),
    );
  } catch {
    return new Set();
  }
}

export interface RunResult {
  states: Record<string, ResourceState>;
  submitted: number;
  reused: number;
  verified: number;
  remaining: number;
  /** Items sent to Hub in this run that still need QDN confirmation. */
  confirming: string[];
  message: string;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Run fn over items with at most `limit` calls in flight; results keep input order. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index], index);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

/**
 * Check QDN, then send every item that needs it to Hub in dependency order.
 * Nothing waits for chain confirmation between items: QDN references are
 * fixed service/name/identifier values. Confirmation runs afterwards in
 * confirmPublication and never blocks or repeats an upload.
 */
export async function runPublication(o: RunOptions): Promise<RunResult> {
  validateSelection(o.resources, o.selected);
  const states = { ...o.states };
  const selected = o.resources.filter((r) => o.selected.has(r.id));
  const verified = new Set<string>();
  const confirming: string[] = [];
  let submitted = 0;
  let reused = 0;
  const wait = o.wait ?? sleep;
  const set = (r: HandoffResource, patch: Partial<ResourceState>) => {
    const previous = states[r.id] || {
      status: "handoff_ready" as const,
      reason: "",
      txSignature: null,
      updatedAt: "",
    };
    states[r.id] = {
      ...previous,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    o.save({ ...states });
  };
  const matched = (r: HandoffResource, p: Probe) => {
    verified.add(r.id);
    set(r, {
      status: "remote_verified",
      reason: p.reason,
      verification: p.verification,
      confirmedAt: new Date().toISOString(),
    });
  };
  await o.verifyAccount();

  // 1. Preflight: one listing, then probe only what already exists.
  o.progress({
    phase: "Checking QDN",
    done: 0,
    total: selected.length,
    detail: "Looking up what is already published under this name…",
  });
  let surveyed: Map<string, Probe> | null = null;
  if (o.survey) {
    try {
      surveyed = await o.survey(selected);
    } catch {
      surveyed = null;
    }
  }
  const preflightDeadline = Date.now() + (o.verificationBudgetMs ?? 60_000);
  let checked = 0;
  const probes = await mapLimit(selected, o.concurrency ?? 4, async (r) => {
    const listed = surveyed?.get(r.id);
    let p =
      listed && listed.presence === "new" && !needsReconciliation(states[r.id])
        ? listed
        : await o.probe(r);
    while (
      !o.readOnly &&
      p.presence === "waiting" &&
      Date.now() < preflightDeadline
    ) {
      await wait(o.waitMs ?? 4000);
      p = await o.probe(r);
    }
    checked++;
    o.progress({
      phase: "Checking QDN",
      done: checked,
      total: selected.length,
      detail: "Checked " + displayName(r),
    });
    return p;
  });
  const lost = await lostUploads(
    o,
    selected.filter(
      (r, i) =>
        needsReconciliation(states[r.id]) &&
        ["new", "different"].includes(probes[i].presence),
    ),
  );
  let unresolved = false;
  let collisions = false;
  selected.forEach((r, i) => {
    const p = probes[i];
    if (lost.has(r.id))
      set(r, {
        status: "handoff_ready",
        writeAttempted: false,
        txSignature: null,
        submittedAt: null,
        attemptStartedAt: null,
        hubError: null,
      });
    if (p.presence === "matching") {
      matched(r, p);
      reused++;
    } else if (needsReconciliation(states[r.id])) {
      unresolved = true;
      set(r, {
        status: "pending_confirmation",
        writeAttempted: true,
        reason: waitingReason(states[r.id]),
        verification: p.verification,
      });
    } else if (p.presence === "waiting" || p.presence === "unknown") {
      unresolved = true;
      set(r, { status: "blocked", reason: p.reason });
    } else if (p.presence === "different" && !o.allowUpdates) {
      collisions = true;
      set(r, {
        status: "blocked",
        reason:
          "Different content already exists. Turn on Replace existing content to update it.",
        verification: p.verification,
      });
    } else
      set(r, {
        status: "handoff_ready",
        reason: p.reason,
        verification: p.verification,
      });
  });
  const finish = (message: string): RunResult => ({
    states,
    submitted,
    reused,
    verified: verified.size,
    remaining: selected.length - verified.size,
    confirming,
    message,
  });
  if (o.readOnly || unresolved || collisions)
    return finish(
      o.readOnly
        ? "Read-only check finished. No uploads were requested." +
          (lost.size
            ? " Items that never reached QDN: " +
              lost.size +
              ". They can be published again."
            : "")
        : unresolved
          ? "No uploads started: some items need another QDN check. Use Check again."
          : "No uploads started: existing content needs your permission to replace it.",
    );

  // 2. Upload: every remaining item, dependency order, no waiting in between.
  const pending = new Set(
    selected.filter((r) => !verified.has(r.id)).map((r) => r.id),
  );
  const groups = planApprovalGroups(o.resources, pending, o.maxGroup);
  for (let index = 0; index < groups.length; index++) {
    const group = groups[index];
    if (index > 0) await o.verifyAccount();
    o.progress({
      phase: "Publishing",
      done: submitted,
      total: pending.size,
      detail:
        (groups.length > 1
          ? "Hub approval " + (index + 1) + " of " + groups.length + " · "
          : "") +
        group.length +
        " items. Approve in Hub and keep this page open while Hub uploads.",
    });
    // Persist uncertainty BEFORE entering the external signing/upload call.
    const startedAt = new Date().toISOString();
    for (const r of group)
      set(r, {
        status: "submitted",
        writeAttempted: true,
        attemptStartedAt: startedAt,
        submittedAt: startedAt,
        hubError: null,
        reason: "Sent to Hub. Waiting for upload.",
      });
    let response: unknown;
    let failure: unknown;
    try {
      response = await o.submit(group);
    } catch (error) {
      failure = error;
    }
    const results = submissionResults(group, response, failure);
    results.forEach((result, i) => set(group[i], result));
    const attempted = group.filter((r) => states[r.id].status !== "declined");
    submitted += attempted.length;
    confirming.push(...attempted.map((r) => r.id));
    if (failure)
      return finish(
        attempted.length === 0
          ? "Hub did not publish: " +
              toBridgeError(failure).message +
              (submitted
                ? " Items sent earlier are not affected."
                : " Nothing was uploaded or paid.")
          : "Hub stopped before finishing. " +
              submitted +
              " items were sent; use Check again before publishing the rest.",
      );
  }
  return finish(
    submitted === 0
      ? "All selected items already match QDN. No uploads were needed."
      : "Published: " +
          submitted +
          " items sent. Confirming them on QDN in the background.",
  );
}

function waitingReason(state: ResourceState): string {
  const settles = settlesAt(state);
  return (
    (state.hubError ? "Hub reported a problem: " + state.hubError + " " : "") +
    "An earlier upload is not confirmed yet. Use Check again; it will not be uploaded twice." +
    (Number.isFinite(settles) && settles > Date.now()
      ? " If it never reached QDN, it can be published again after " +
        new Date(settles).toLocaleString() +
        "."
      : "")
  );
}

export interface ConfirmOptions {
  resources: HandoffResource[];
  ids: string[];
  states: Record<string, ResourceState>;
  probe: (r: HandoffResource) => Promise<Probe>;
  save: (states: Record<string, ResourceState>) => void;
  progress: (p: Progress) => void;
  budgetMs?: number;
  waitMs?: number;
  wait?: (ms: number) => Promise<void>;
  concurrency?: number;
  signal?: { aborted: boolean };
}

/**
 * Read back items already sent to Hub until each matches its package hash or
 * the budget ends. It only reads; it never uploads or asks Hub for anything.
 */
export async function confirmPublication(o: ConfirmOptions) {
  const states = { ...o.states };
  const byId = new Map(o.resources.map((r) => [r.id, r]));
  const open = new Set(o.ids.filter((id) => byId.has(id)));
  const total = open.size;
  const deadline = Date.now() + (o.budgetMs ?? 15 * 60_000);
  const wait = o.wait ?? sleep;
  let first = true;
  while (open.size && !o.signal?.aborted && (first || Date.now() < deadline)) {
    first = false;
    const round = [...open].map((id) => byId.get(id)!);
    await mapLimit(round, o.concurrency ?? 4, async (r) => {
      if (o.signal?.aborted) return;
      const p = await o.probe(r);
      const at = new Date().toISOString();
      if (p.presence === "matching") {
        open.delete(r.id);
        states[r.id] = {
          ...states[r.id],
          status: "remote_verified",
          reason: p.reason,
          verification: p.verification,
          confirmedAt: at,
          updatedAt: at,
        };
      } else if (p.presence === "different") {
        states[r.id] = {
          ...states[r.id],
          status: "pending_confirmation",
          reason:
            "QDN still shows older content for this item. This is normal for a few minutes after publishing.",
          verification: p.verification,
          updatedAt: at,
        };
      } else {
        states[r.id] = {
          ...states[r.id],
          status: "pending_confirmation",
          reason: states[r.id]?.hubError
            ? waitingReason(states[r.id])
            : "Published; waiting for the network to confirm it.",
          verification: p.verification,
          updatedAt: at,
        };
      }
      o.progress({
        phase: "Confirming on QDN",
        done: total - open.size,
        total,
        detail:
          total - open.size + " of " + total + " confirmed. You can keep working.",
      });
    });
    o.save({ ...states });
    if (!open.size || Date.now() >= deadline || o.signal?.aborted) break;
    await wait(o.waitMs ?? 5000);
  }
  return {
    states,
    confirmed: total - open.size,
    remaining: open.size,
    total,
  };
}

export function displayName(r: HandoffResource): string {
  return typeof r.metadata?.title === "string" && r.metadata.title.trim()
    ? r.metadata.title
    : r.relativePath.split("/").pop() || r.identifier;
}
/**
 * The title and description Qortal stores with a resource. The website is
 * listed as its owner described it; other resources name their handoff.
 */
export function publicationDetails(r: HandoffResource, handoffId?: string): Record<string, unknown> {
  if (r.kind !== "site")
    return {
      title: displayName(r),
      description: "Qortal Migration Studio handoff " + handoffId,
    };
  return { ...siteListing({ ...r.metadata, title: r.metadata?.title ?? r.name }), isMultiFileZip: true };
}
export function formatSize(bytes: number): string {
  return bytes < 1024
    ? bytes + " B"
    : bytes < 1024 ** 2
      ? (bytes / 1024).toFixed(1) + " KB"
      : (bytes / 1024 ** 2).toFixed(1) + " MB";
}
