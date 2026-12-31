import { fetchQdnBase64, getResourceStatus, requestQortal } from "./bridge.ts";
import { sha256Bytes, type HandoffResource } from "./handoff.ts";
import { ledgerKey, type Probe } from "./workflow.ts";

function decode(value: unknown): Uint8Array {
  if (typeof value !== "string")
    throw new Error("The node did not return exact file bytes.");
  const text = value.replace(/\s+/g, "");
  if (text && (!/^[A-Za-z0-9+/]+={0,2}$/.test(text) || text.length % 4))
    throw new Error("The node returned an invalid file response.");
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}
/** Qortal Core's "No file exists at filepath" answer. */
const CORE_FILE_NOT_FOUND = 1401;

/** A file's bytes, or null when the published version does not contain the file. */
async function memberBytes(
  r: HandoffResource,
  filepath: string,
): Promise<Uint8Array | null> {
  try {
    return decode(
      await requestQortal({
        action: "FETCH_QDN_RESOURCE",
        service: r.service,
        name: r.name,
        identifier: r.identifier,
        filepath,
        encoding: "base64",
      }),
    );
  } catch {
    const params = new URLSearchParams({ filepath, encoding: "base64" });
    const response = await fetch(
      "/arbitrary/" +
        [r.service, r.name, r.identifier].map(encodeURIComponent).join("/") +
        "?" +
        params,
      { cache: "no-store", signal: AbortSignal.timeout(30_000) },
    );
    if (response.status === 404) {
      const answer = await response.json().catch(() => null);
      if (answer?.error === CORE_FILE_NOT_FOUND) return null;
    }
    if (!response.ok)
      throw new Error("File read is not ready (HTTP " + response.status + ").");
    return decode(await response.text());
  }
}
async function inspect(r: HandoffResource): Promise<Probe> {
  try {
    const raw = await getResourceStatus(r.service, r.name, r.identifier);
    const status =
      raw && typeof raw === "object"
        ? (raw as { status?: string | number }).status
        : "";
    const name =
      typeof status === "number"
        ? (
            {
              1: "PUBLISHED",
              2: "NOT_PUBLISHED",
              3: "DOWNLOADING",
              4: "DOWNLOADED",
              5: "BUILDING",
              6: "READY",
              7: "MISSING_DATA",
              8: "BUILD_FAILED",
              9: "UNSUPPORTED",
              10: "BLOCKED",
            } as Record<number, string>
          )[status]
        : status;
    if (name === "NOT_PUBLISHED")
      return { presence: "new", reason: "New item. Ready to upload." };
    if (!name)
      return {
        presence: "unknown",
        reason:
          "QDN did not return a usable status. Recheck before publishing.",
      };
    if (["UNSUPPORTED", "BLOCKED", "BUILD_FAILED"].includes(name))
      return {
        presence: "unknown",
        reason:
          "The node reports " +
          name.toLowerCase().replace(/_/g, " ") +
          ". Check the node and try Recheck pending.",
      };
    if (name !== "READY") {
      // Trigger the local build; MISSING_DATA is existing-but-unavailable, never new.
      await requestQortal({
        action: "GET_QDN_RESOURCE_STATUS",
        service: r.service,
        name: r.name,
        identifier: r.identifier,
        build: true,
      });
      return {
        presence: "waiting",
        reason:
          "QDN is preparing this item (" +
          name.toLowerCase().replace(/_/g, " ") +
          "). Recheck pending; no new upload is needed yet.",
      };
    }
    if (r.service === "APP" || r.service === "WEBSITE") {
      const members = r.metadata?.bundle?.files;
      if (!members?.length)
        return {
          presence: "unknown",
          reason: "The site has no file manifest for verification.",
        };
      const verified = [];
      for (const member of members) {
        const bytes = await memberBytes(r, member.path);
        // The node has this version complete (READY), so a file that is not in
        // it means that something else is published here, not a failed check.
        if (!bytes)
          return {
            presence: "different",
            reason:
              "Something else is published at this address: " +
              member.path +
              " is not part of it.",
            verification: { path: member.path, expectedHash: member.sha256 },
          };
        const hash = await sha256Bytes(bytes);
        if (bytes.length !== member.bytes || hash !== member.sha256)
          return {
            presence: "different",
            reason: "Existing site content differs: " + member.path,
            verification: {
              path: member.path,
              expectedHash: member.sha256,
              remoteHash: hash,
            },
          };
        verified.push({ path: member.path, bytes: bytes.length, sha256: hash });
      }
      return {
        presence: "matching",
        reason: "Every site file matches the package.",
        verification: { transport: "filepath:base64", members: verified },
      };
    }
    const bytes = await fetchQdnBase64(r.service, r.name, r.identifier);
    const hash = await sha256Bytes(bytes);
    const verification = {
      transport: "qortalRequest:FETCH_QDN_RESOURCE:base64",
      expectedHash: r.sha256,
      remoteHash: hash,
      expectedBytes: r.bytes,
      remoteBytes: bytes.length,
    };
    return bytes.length === r.bytes && hash === r.sha256
      ? {
          presence: "matching",
          reason: "Exact content verified on QDN.",
          verification,
        }
      : {
          presence: "different",
          reason: "Different content already exists on QDN.",
          verification,
        };
  } catch (error) {
    return {
      presence: "unknown",
      reason: "Could not verify QDN: " + (error as Error).message,
    };
  }
}
export async function probeResource(r: HandoffResource): Promise<Probe> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      inspect(r),
      new Promise<Probe>((resolve) => {
        timer = setTimeout(
          () =>
            resolve({
              presence: "unknown",
              reason:
                "QDN check timed out. Use Recheck pending; no upload was started by this check.",
            }),
          45_000,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function commonPrefix(values: string[]): string {
  if (!values.length) return "";
  let prefix = values[0];
  for (const value of values.slice(1)) {
    let i = 0;
    while (i < prefix.length && i < value.length && prefix[i] === value[i]) i++;
    prefix = prefix.slice(0, i);
    if (!prefix) break;
  }
  return prefix;
}

/**
 * One QDN search per target name instead of one status call per item. Items
 * the search does not list are new; listed items are left to probeResource.
 * Returns null when the search is unavailable, so the caller probes every item.
 */
export async function surveyResources(
  resources: HandoffResource[],
  search: (params: Record<string, unknown>) => Promise<unknown> = (params) =>
    requestQortal({ action: "SEARCH_QDN_RESOURCES", ...params } as never),
): Promise<Map<string, Probe> | null> {
  const byName = new Map<string, HandoffResource[]>();
  for (const r of resources)
    byName.set(r.name, [...(byName.get(r.name) || []), r]);
  const out = new Map<string, Probe>();
  for (const [name, group] of byName) {
    const prefix = commonPrefix(group.map((r) => r.identifier));
    let listed: unknown;
    try {
      listed = await search({
        name,
        exactMatchNames: true,
        mode: "ALL",
        includeMetadata: false,
        includeStatus: false,
        limit: 0,
        ...(prefix.length >= 3 ? { identifier: prefix, prefix: true } : {}),
      });
    } catch {
      return null;
    }
    if (!Array.isArray(listed)) return null;
    const existing = new Set(
      listed
        .filter(
          (entry): entry is Record<string, unknown> =>
            Boolean(entry) && typeof entry === "object",
        )
        .filter((entry) => String(entry.name ?? name) === name)
        .map((entry) => String(entry.service) + "|" + String(entry.identifier ?? "default")),
    );
    for (const r of group)
      out.set(
        r.id,
        existing.has(r.service + "|" + r.identifier)
          ? { presence: "unknown", reason: "Already on QDN; checking content." }
          : { presence: "new", reason: "New item. Ready to upload." },
      );
  }
  return out;
}

/**
 * Where the account published since a moment, confirmed or not, read from the
 * node. Null when the node does not answer or the list is too long to finish.
 */
export async function publishedSince(
  address: string,
  sinceMs: number,
  read: (url: string) => Promise<Response> = (url) =>
    fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) }),
): Promise<Set<string> | null> {
  const limit = 200;
  const keys = new Set<string>();
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({
      txType: "ARBITRARY",
      address,
      confirmationStatus: "BOTH",
      reverse: "true",
      limit: String(limit),
      offset: String(page * limit),
    });
    const response = await read("/transactions/search?" + params);
    if (!response.ok) return null;
    const list: unknown = await response.json();
    if (!Array.isArray(list)) return null;
    for (const tx of list as Array<Record<string, unknown>>)
      if (Number(tx.timestamp) >= sinceMs)
        keys.add(ledgerKey(String(tx.name), String(tx.identifier ?? "default")));
    if (
      list.length < limit ||
      Number((list[list.length - 1] as Record<string, unknown>).timestamp) < sinceMs
    )
      return keys;
  }
  return null;
}
