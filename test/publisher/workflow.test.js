import test from "node:test";
import assert from "node:assert/strict";
import {
  confirmPublication,
  mapLimit,
  runPublication,
  selectWithDependencies,
  submissionResults,
  needsReconciliation,
} from "../../viewer/src/publisher/workflow.ts";
import {
  unpackZip,
  buildFolderMap,
} from "../../viewer/src/publisher/handoff.ts";
import { probeResource, publishedSince, surveyResources } from "../../viewer/src/publisher/verification.ts";
import { requestQortal } from "../../viewer/src/publisher/bridge.ts";
import { zipSync } from "fflate";
const resource = (id, dependsOn = []) => ({
  id,
  kind: "content",
  service: "DOCUMENT",
  name: "TestName",
  identifier: id,
  relativePath: "payload/" + id,
  bytes: 10,
  contentType: "text/plain",
  sha256: "sha256:" + "a".repeat(64),
  order: 0,
  dependsOn,
});
const chain = [resource("A"), resource("B", ["A"]), resource("C", ["B"])];
const state = (status, extra = {}) => ({
  status,
  reason: "",
  txSignature: null,
  updatedAt: "2026-11-23T00:00:00.000Z",
  ...extra,
});
function harness(overrides = {}) {
  const writes = [];
  const saved = [];
  const uploaded = new Set();
  return {
    writes,
    saved,
    uploaded,
    options: {
      resources: chain,
      selected: new Set(["A", "B", "C"]),
      states: {},
      allowUpdates: false,
      verificationBudgetMs: 0,
      verifyAccount: async () => {},
      progress: () => {},
      save: (s) => saved.push(structuredClone(s)),
      probe: async (r) => ({
        presence: uploaded.has(r.id) ? "matching" : "new",
        reason: "test",
      }),
      submit: async (batch) => {
        writes.push(batch.map((r) => r.id));
        batch.forEach((r) => uploaded.add(r.id));
        return batch.map(() => ({ signature: "test-signature" }));
      },
      ...overrides,
    },
  };
}
test("selection removes all descendants and re-adds every dependency", () => {
  const selected = selectWithDependencies(
    chain,
    new Set(["A", "B", "C"]),
    "A",
    false,
  );
  assert.deepEqual([...selected], []);
  assert.deepEqual(
    [...selectWithDependencies(chain, new Set(), "C", true)],
    ["A", "B", "C"],
  );
});
test("missing dependencies block before any upload", async () => {
  const h = harness({ selected: new Set(["C"]) });
  await assert.rejects(() => runPublication(h.options), /required resource/i);
  assert.equal(h.writes.length, 0);
});
function confirmOptions(h, result, overrides = {}) {
  return {
    resources: h.options.resources,
    ids: result.confirming,
    states: result.states,
    probe: h.options.probe,
    save: () => {},
    progress: () => {},
    budgetMs: 0,
    ...overrides,
  };
}
test("one approval sends the whole dependency chain in order, then confirms in the background", async () => {
  const h = harness({ resources: [chain[2], chain[0], chain[1]] });
  const result = await runPublication(h.options);
  assert.deepEqual(h.writes, [["A", "B", "C"]]);
  assert.equal(result.submitted, 3);
  assert.equal(result.verified, 0);
  assert.deepEqual(result.confirming.sort(), ["A", "B", "C"]);
  assert.match(result.message, /Published: 3 items sent/);
  assert.ok(
    h.saved.some((s) => s.A?.writeAttempted && s.A.status === "submitted"),
  );
  const confirmed = await confirmPublication(confirmOptions(h, result));
  assert.equal(confirmed.confirmed, 3);
  assert.equal(confirmed.remaining, 0);
  assert.ok(
    ["A", "B", "C"].every(
      (id) => confirmed.states[id].status === "remote_verified",
    ),
  );
  assert.equal(h.writes.length, 1);
});
test("a 51-item site is one Hub request; very large sites split at 200 without waiting", async () => {
  const site = Array.from({ length: 51 }, (_, i) =>
    resource("item" + i, i === 50 ? ["item49"] : []),
  );
  const small = harness({
    resources: site,
    selected: new Set(site.map((r) => r.id)),
  });
  await runPublication(small.options);
  assert.deepEqual(
    small.writes.map((r) => r.length),
    [51],
  );
  const items = Array.from({ length: 401 }, (_, i) => resource("item" + i));
  const big = harness({
    resources: items,
    selected: new Set(items.map((r) => r.id)),
  });
  const result = await runPublication(big.options);
  assert.deepEqual(
    big.writes.map((r) => r.length),
    [200, 200, 1],
  );
  assert.equal(result.submitted, 401);
});
test("the survey skips per-item probes for new items and probes only listed ones", async () => {
  const probed = [];
  const h = harness({
    survey: async (list) =>
      new Map(
        list.map((r) => [
          r.id,
          r.id === "B"
            ? { presence: "unknown", reason: "listed" }
            : { presence: "new", reason: "new" },
        ]),
      ),
    probe: async (r) => {
      probed.push(r.id);
      return { presence: "matching", reason: "same bytes" };
    },
  });
  const result = await runPublication(h.options);
  assert.deepEqual(probed, ["B"]);
  assert.equal(result.reused, 1);
  assert.deepEqual(h.writes, [["A", "C"]]);
});
test("a failed survey falls back to probing every item", async () => {
  const probed = [];
  const h = harness({
    survey: async () => {
      throw Error("search unavailable");
    },
    probe: async (r) => {
      probed.push(r.id);
      return { presence: "new", reason: "new" };
    },
  });
  await runPublication(h.options);
  assert.deepEqual(probed.sort(), ["A", "B", "C"]);
  assert.equal(h.writes.length, 1);
});
test("surveyResources lists one name with one search and marks only listed items as existing", async () => {
  const calls = [];
  const items = [
    resource("qms-a"),
    { ...resource("qms-b"), service: "IMAGE" },
    resource("qms-c"),
  ];
  const map = await surveyResources(items, async (params) => {
    calls.push(params);
    return [
      { name: "TestName", service: "IMAGE", identifier: "qms-b" },
      { name: "TestName", service: "DOCUMENT", identifier: "qms-zzz" },
    ];
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].identifier, "qms-");
  assert.equal(calls[0].prefix, true);
  assert.equal(calls[0].exactMatchNames, true);
  assert.equal(map.get("qms-a").presence, "new");
  assert.equal(map.get("qms-b").presence, "unknown");
  assert.equal(map.get("qms-c").presence, "new");
  assert.equal(
    await surveyResources(items, async () => ({ error: "nope" })),
    null,
  );
});
test("a declined Hub request stops the run and nothing is marked as attempted", async () => {
  const h = harness({
    submit: async (batch) => {
      h.writes.push(batch.map((r) => r.id));
      throw Error("User declined request");
    },
  });
  const result = await runPublication(h.options);
  assert.equal(h.writes.length, 1);
  assert.equal(result.submitted, 0);
  assert.deepEqual(result.confirming, []);
  assert.match(result.message, /declined/);
  assert.equal(result.states.A.status, "declined");
});
test("mapLimit keeps order and never exceeds its limit", async () => {
  let active = 0;
  let peak = 0;
  const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 2));
    active--;
    return n * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12]);
  assert.ok(peak <= 2);
});
test("pending recovery remains protected over repeated publish clicks, including legacy blocked sessions", async () => {
  for (const prior of [
    state("pending_confirmation"),
    state("blocked", {
      reason:
        "An earlier attempt has no confirmed outcome. Reconcile it before any retry;",
    }),
  ]) {
    const h = harness({
      resources: [chain[0]],
      selected: new Set(["A"]),
      states: { A: prior },
      probe: async () => ({ presence: "new", reason: "not yet visible" }),
    });
    for (let i = 0; i < 3; i++) {
      const result = await runPublication(h.options);
      h.options.states = result.states;
      assert.equal(result.states.A.status, "pending_confirmation");
    }
    assert.equal(h.writes.length, 0);
  }
});
test("read-only reconciliation verifies uploaded content without resubmitting", async () => {
  const h = harness({
    readOnly: true,
    states: { A: state("pending_confirmation", { writeAttempted: true }) },
  });
  h.uploaded.add("A");
  const result = await runPublication(h.options);
  assert.equal(result.verified, 1);
  assert.equal(h.writes.length, 0);
});
test("saved remote_verified is rechecked and never treated as fresh proof", async () => {
  const h = harness({
    states: { A: state("remote_verified") },
    probe: async () => ({ presence: "different", reason: "Changed content" }),
  });
  const result = await runPublication(h.options);
  assert.equal(result.verified, 0);
  assert.equal(result.submitted, 0);
  assert.equal(result.states.A.status, "blocked");
});
test("slow confirmation stays honest, never pauses the upload and never re-uploads", async () => {
  const h = harness({
    probe: async () => ({ presence: "new", reason: "Not visible yet" }),
  });
  const result = await runPublication(h.options);
  assert.deepEqual(h.writes, [["A", "B", "C"]]);
  const confirmed = await confirmPublication(confirmOptions(h, result));
  assert.equal(confirmed.confirmed, 0);
  assert.equal(confirmed.remaining, 3);
  assert.equal(confirmed.states.A.status, "pending_confirmation");
  assert.equal(needsReconciliation(confirmed.states.A), true);
  h.options.states = confirmed.states;
  const again = await runPublication(h.options);
  assert.equal(h.writes.length, 1);
  assert.match(again.message, /No uploads started/);
});
test("unknown QDN state and account switch fail before writing", async () => {
  const h = harness({
    probe: async () => ({ presence: "unknown", reason: "Node unreachable" }),
  });
  const result = await runPublication(h.options);
  assert.equal(result.submitted, 0);
  assert.match(result.message, /No uploads started/);
  const switched = harness({
    verifyAccount: async () => {
      throw Error("Account changed");
    },
  });
  await assert.rejects(
    () => runPublication(switched.options),
    /Account changed/,
  );
  assert.equal(switched.writes.length, 0);
});
test("something else at the website address counts as existing content, not as a failed check", async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    delete globalThis.qortalRequest;
  });
  globalThis.qortalRequest = async ({ action }) => {
    if (action === "GET_QDN_RESOURCE_STATUS") return { status: "READY" };
    throw Error("Not found");
  };
  const site = {
    id: "S",
    service: "WEBSITE",
    name: "Demo",
    identifier: "default",
    metadata: { bundle: { files: [{ path: "qms-cms-config.json", bytes: 2, sha256: "sha256:" + "0".repeat(64) }] } },
  };
  globalThis.fetch = async () =>
    Response.json({ error: 1401, message: "No file exists at filepath" }, { status: 404 });
  assert.equal((await probeResource(site)).presence, "different");
  // Any other failure still proves nothing.
  globalThis.fetch = async () => new Response("Not found", { status: 404 });
  assert.equal((await probeResource(site)).presence, "unknown");
});
test("update permission is required for differing bytes", async () => {
  const h = harness({
    probe: async (r) => ({
      presence: h.uploaded.has(r.id) ? "matching" : "different",
      reason: "different",
    }),
  });
  await runPublication(h.options);
  assert.equal(h.writes.length, 0);
  h.options.allowUpdates = true;
  const result = await runPublication(h.options);
  assert.deepEqual(h.writes, [["A", "B", "C"]]);
  const confirmed = await confirmPublication(confirmOptions(h, result));
  assert.equal(confirmed.confirmed, 3);
});
test("partial responses retain identity-specific errors and incomplete arrays do not imply success", () => {
  const resources = [
    resource("same"),
    { ...resource("same"), service: "IMAGE" },
  ];
  const result = submissionResults(resources, {
    error: {
      unsuccessfulPublishes: [
        { identifier: "same", service: "IMAGE", reason: "Storage unavailable" },
      ],
    },
  });
  assert.equal(result[1].reason, "Storage unavailable");
  assert.notEqual(result[0].reason, "Storage unavailable");
  assert.equal(result[1].writeAttempted, true);
  const incomplete = submissionResults(resources, [{ signature: "sig" }]);
  assert.equal(
    incomplete.every((r) => r.status === "pending_confirmation"),
    true,
  );
  const denied = submissionResults(
    resources,
    null,
    new Error("User declined request"),
  );
  assert.equal(
    denied.every((r) => r.status === "declined" && !r.writeAttempted),
    true,
  );
});
test("ZIP extraction limits real expansion and rejects unsafe and normalized duplicate paths", () => {
  const payload = zipSync({ "payload/a": new Uint8Array(4096) });
  assert.throws(() => unpackZip(payload, 1024), /safety limit/);
  assert.throws(
    () => unpackZip(zipSync({ "../escape": new Uint8Array([1]) })),
    /unsafe/i,
  );
  assert.throws(
    () => unpackZip(zipSync({ "/payload/file": new Uint8Array([1]) })),
    /unsafe/i,
  );
  assert.throws(
    () =>
      unpackZip(
        zipSync({ a: new Uint8Array([1]), b: new Uint8Array([2]) }),
        1024,
        1,
      ),
    /too many/,
  );
  assert.equal(unpackZip(payload)["payload/a"].length, 4096);
});
test("folder import checks the aggregate size before reading file contents", async () => {
  await assert.rejects(
    () =>
      buildFolderMap([
        {
          name: "huge",
          size: 513 * 1024 * 1024,
          arrayBuffer: () => {
            throw Error("must not read");
          },
        },
      ]),
    /512 MB/,
  );
});

test("a preparing QDN item is rechecked within the first approved run instead of requiring a second click", async () => {
  let probes = 0;
  const h = harness({
    resources: [chain[0]],
    selected: new Set(["A"]),
    verificationBudgetMs: 1000,
    waitMs: 1,
    probe: async (r) => ({
      presence: h.uploaded.has(r.id)
        ? "matching"
        : ++probes < 3
          ? "waiting"
          : "new",
      reason: "test",
    }),
  });
  const result = await runPublication(h.options);
  assert.equal(h.writes.length, 1);
  const confirmed = await confirmPublication(confirmOptions(h, result));
  assert.equal(confirmed.confirmed, 1);
});

test("every way Hub refuses a group publish leaves the items free to publish again", async () => {
  // Hub 3.1.0 rejects with a plain object and in the user's language.
  for (const text of ["User declined request", "Kasutaja keeldus taotlusest", "Your QORT balance is insufficient"]) {
    const h = harness({ submit: async () => { throw { error: text, message: text }; } });
    const result = await runPublication(h.options);
    assert.equal(result.submitted, 0);
    assert.ok(result.message.includes(text));
    assert.equal(result.states.A.status, "declined");
    assert.equal(needsReconciliation(result.states.A), false);
  }
});
test("a timeout or a broken bridge stays uncertain and is never sent again by itself", async () => {
  for (const reason of [
    "The request timed out",
    "QAPP_BRIDGE_ERROR",
    { error: "timeout", message: "Request timed out after 1 ms" },
    { error: "An error has occurred", message: "An error has occurred" },
    { odd: true },
    null,
  ]) {
    const h = harness({ submit: async () => { throw reason; } });
    const result = await runPublication(h.options);
    assert.equal(result.states.A.status, "pending_confirmation", JSON.stringify(reason));
    assert.equal(needsReconciliation(result.states.A), true);
  }
});
test("a partly completed group publish that Hub rejects is not taken for a refusal", async (t) => {
  t.after(() => { delete globalThis.qortalRequest; });
  globalThis.qortalRequest = async () => {
    throw { error: { unsuccessfulPublishes: [{ identifier: "C", service: "DOCUMENT", name: "TestName", reason: "TOO_MANY_UNCONFIRMED" }] }, message: "An error has occurred" };
  };
  const h = harness({ submit: () => requestQortal({ action: "PUBLISH_MULTIPLE_QDN_RESOURCES", resources: [] }) });
  const result = await runPublication(h.options);
  assert.equal(result.submitted, 3);
  assert.equal(result.states.A.hubError, null);
  assert.equal(result.states.C.hubError, "TOO_MANY_UNCONFIRMED");
  assert.ok(["A", "B", "C"].every((id) => needsReconciliation(result.states[id])));
});
test("an upload is released only when it is old enough and the account has no transaction for it", async () => {
  const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  const run = async (extra, ledger, presence = "new") => {
    const h = harness({
      resources: [chain[0]], selected: new Set(["A"]), readOnly: true, ledger,
      states: { A: state("pending_confirmation", { writeAttempted: true, ...extra }) },
      probe: async () => ({ presence, reason: "test" }),
    });
    return needsReconciliation((await runPublication(h.options)).states.A);
  };
  const none = async () => new Set();
  const failed = { hubError: "Storage", submittedAt: ago(11) };
  assert.equal(await run(failed, none), false);
  assert.equal(await run(failed, none, "different"), false);
  assert.equal(await run(failed, none, "unknown"), true);
  assert.equal(await run(failed, async () => new Set(["TestName|A"])), true);
  assert.equal(await run(failed, async () => null), true);
  assert.equal(await run(failed, async () => { throw Error("offline"); }), true);
  assert.equal(await run({ hubError: "Storage", submittedAt: ago(5) }, none), true);
  assert.equal(await run({ submittedAt: ago(60) }, none), true);
  assert.equal(await run({ submittedAt: ago(121) }, none), false);
  assert.equal(await run({ submittedAt: ago(121), txSignature: "sig" }, none), true);
  assert.equal(await run({}, none), true);
});
test("publishedSince reads every page back to the given moment and never guesses", async () => {
  const urls = [];
  const page = (from) => Array.from({ length: 200 }, (_, i) => ({ timestamp: from - i, name: "N", identifier: "i" + (from - i) }));
  const read = async (url) => { urls.push(url); return Response.json(page(1000 - (urls.length - 1) * 200)); };
  const keys = await publishedSince("Qx", 700, read);
  assert.equal(urls.length, 2);
  assert.ok(keys.has("N|i700") && !keys.has("N|i699"));
  assert.match(urls[0], /confirmationStatus=BOTH/);
  assert.deepEqual([...(await publishedSince("Qx", 0, async () => Response.json([{ timestamp: 1, name: "N" }])))], ["N|default"]);
  assert.equal(await publishedSince("Qx", 0, async () => new Response("", { status: 500 })), null);
});
