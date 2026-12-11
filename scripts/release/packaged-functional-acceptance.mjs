#!/usr/bin/env node
/**
 * Packaged-Electron functional acceptance for the essential migration workflow.
 *
 * Drives the *packaged* app's guided studio over CDP against deterministic
 * WordPress fixtures and asserts recorded engine state, not click outcomes:
 *
 *   A. "Try a few recent items" indexes exactly the three fixture posts with
 *      their referenced taxonomy and media dependencies
 *   B. the same selection produces a ready three-item plan for review
 *   C. "Bring over the whole archive" completes a full inventory on a small fixture
 *   D. Pause safely -> Continue saved work completes without duplicate index entries
 *   E. Cancel this operation stops the run and preserves the project
 *   F. an interrupted full-archive checkpoint survives a restart and does not
 *      block a new recent-items selection
 *   G. failure paths are visible in the step that failed
 *   I. reaching review starts exactly one plan.create and shows no stale error
 *   J. a NASA-shaped short page still fills the requested window
 *
 * The GUI runs with Xvfb (natively for --rootfs=/, otherwise from an isolated
 * rootfs) and the app natively (Electron needs /proc). CDP is bound to
 * 127.0.0.1 only for the run.
 */
import { spawn, execFileSync } from 'node:child_process';
import { access, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../lib/engine/index.js';
import { fixedDiskProbe } from '../../lib/engine/disk.js';
import { GIB } from '../../lib/engine/config.js';
import {
  createFixtureData,
  createLargeFixtureData,
  startWordpressFixtureServer
} from '../../test-support/wordpress/fixtureServer.js';
import {
  checkSelectedContent,
  chooseContent,
  click,
  goHome,
  openProject,
  setField,
  visibleText,
  waitFor,
  waitRunning,
  waitWorkflowSettled,
  workflowState
} from './guided-driver.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function argument(name, fallback = null) {
  const entry = process.argv.find((value) => value.startsWith('--' + name + '='));
  return entry ? entry.slice(('--' + name + '=').length) : fallback;
}

const appDir = path.resolve(argument('app', path.join(REPO_ROOT, 'desktop/release/linux-unpacked')));
const rootfs = path.resolve(argument('rootfs', '/home/iffi/dev-workspace/tmp/qms-phase9-rootfs/trixie'));
const work = path.resolve(argument('work', '/tmp/qms-packaged-functional'));
const outFile = path.resolve(argument('out', path.join(work, 'functional-acceptance.json')));
const dataHome = path.join(work, 'datahome');
const dataRoot = path.join(dataHome, 'qortal-migration-studio');
const CDP_PORT = Number(argument('port', '9341'));
const DISPLAY_NUMBER = 99;
const ARCHIVE_MODE = 'content';
const only = argument('only', null);
const wanted = only ? new Set(only.split(',').map((value) => value.trim()).filter(Boolean)) : null;
const sessionScript = path.join(work, 'session.sh');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stage = (label, extra) => process.stderr.write('[stage] ' + label + (extra ? ' ' + JSON.stringify(extra) : '') + '\n');

async function readJson(file, fallback = null) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

// ---------------------------------------------------------------------------
// Fixture data
// ---------------------------------------------------------------------------

async function startBadHtmlServer() {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end('<html><body><h1>Not a WordPress site</h1></body></html>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    url: 'http://127.0.0.1:' + address.port,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

async function startHangingPostsServer() {
  const requests = [];
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    requests.push(url.pathname);
    const sendJson = (body) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === '/wp-json/') {
      return sendJson({
        name: 'Slow fixture', description: 'timeout fixture', url: 'http://127.0.0.1',
        home: 'http://127.0.0.1', gmt_offset: 0, namespaces: ['wp/v2'], authentication: {},
        routes: { '/wp/v2/posts': {}, '/wp/v2/pages': {}, '/wp/v2/media': {} }
      });
    }
    if (url.pathname === '/wp-json/wp/v2/types') {
      return sendJson({
        post: { id: 1, name: 'Posts', rest_base: 'posts', rest_namespace: 'wp/v2' },
        page: { id: 2, name: 'Pages', rest_base: 'pages', rest_namespace: 'wp/v2' }
      });
    }
    // Never answer content or dependency requests: the client must time out.
    return undefined;
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    url: 'http://127.0.0.1:' + address.port,
    requests,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

// ---------------------------------------------------------------------------
// Engine seeding
// ---------------------------------------------------------------------------

function guidedDraft(options) {
  // The guided studio keeps an unfinished selection in settings.guidedDraft.
  // A seeded project opens on the step a returning user would see: Content
  // (step 1) by default, or Website (step 0) for the connection controls.
  return {
    mode: 'sample',
    limit: 5,
    contentTypes: options.contentTypes ?? ['post'],
    batchSize: options.batchSize ?? 3,
    form: { step: options.step ?? 1, title: options.name, qortalName: options.qdnName, description: '', pendingSelection: true }
  };
}

async function seedCompletedQuickScan(projectId, { maxItems = 3 } = {}) {
  const engine = createEngine({ dataRoot, diskProbe: fixedDiskProbe(10 * GIB) });
  try {
    const handle = await engine.projects.open(projectId);
    const result = await handle.source.discover({
      mode: 'quick',
      contentTypes: ['post'],
      perPage: 100,
      selection: { perPage: 100, maxPages: 1, maxItems }
    });
    if (result.status !== 'completed') {
      throw new Error('seeded quick scan did not complete: ' + JSON.stringify(result.error ?? result.status));
    }
    return result;
  } finally {
    await engine.close().catch(() => {});
  }
}

async function seedProject(serverUrl, options) {
  const engine = createEngine({ dataRoot, diskProbe: fixedDiskProbe(10 * GIB) });
  try {
    const project = await engine.projects.create({
      name: options.name,
      source: {
        adapter: 'wordpress',
        baseUrl: options.sourceUrl ?? serverUrl,
        ...(options.sourceExtra ?? {})
      },
      target: { qdnName: options.qdnName, siteName: options.name },
      settings: {
        disk: { reserveBytes: 0, maxBytesPerRun: 0 },
        media: { allowLoopback: true, allowExternalMedia: true, maxRetries: 0, retryDelayMs: 0 },
        guidedDraft: guidedDraft(options)
      }
    });
    return { projectId: project.id, siteId: project.siteId, name: options.name };
  } finally {
    await engine.close().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Recorded project state
// ---------------------------------------------------------------------------

async function projectState(projectId) {
  const root = path.join(dataRoot, 'projects', projectId);
  const snapshot = await readJson(path.join(root, 'state', 'snapshot.json'), {});
  // JournalStore snapshots wrap the live state: { state: { runs, events, ... } }
  // and are only flushed on close. The recovery checkpoint files are written at
  // every terminal/paused boundary while the packaged app still holds the
  // project lock, so they are the live truth for a running acceptance test.
  const stateRoot = snapshot.state ?? snapshot;
  const recoveryDir = path.join(root, 'recovery', 'runs');
  const recoveryFiles = await readdir(recoveryDir, { withFileTypes: true }).catch(() => []);
  const recoveryRuns = [];
  for (const entry of recoveryFiles) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const record = await readJson(path.join(recoveryDir, entry.name), null);
    if (!record || !record.runId) continue;
    recoveryRuns.push({
      id: record.runId,
      kind: record.kind,
      state: record.status,
      phase: record.phase,
      meta: record.meta ?? null,
      step: record.step ?? null,
      resumable: record.resumable === true,
      resumedInto: record.resumeResult ?? null,
      error: null
    });
  }
  const snapshotRuns = Object.values(stateRoot.runs ?? {}).map((run) => ({
    id: run.id,
    kind: run.kind,
    state: run.state,
    phase: run.phase,
    meta: run.meta ?? null,
    step: null,
    resumable: false,
    error: run.error ?? null
  }));
  const byId = new Map(snapshotRuns.map((run) => [run.id, run]));
  for (const run of recoveryRuns) byId.set(run.id, run);
  const runs = [...byId.values()];
  const sourceDir = path.join(root, 'artifacts', 'source', 'wordpress');
  const latest = await readJson(path.join(sourceDir, 'latest.json'), null);
  const report = latest?.reportFile ? await readJson(path.join(sourceDir, latest.reportFile), null) : null;
  let index = null;
  if (latest?.indexFile) {
    index = await readJson(path.join(sourceDir, latest.indexFile), null);
  }
  const batchEntries = await readdir(path.join(sourceDir, 'batches'), { withFileTypes: true }).catch(() => []);
  const batches = batchEntries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const fullStateFiles = [];
  for (const batch of batches) {
    if (await exists(path.join(sourceDir, 'batches', batch, 'full-scan-state.json'))) {
      fullStateFiles.push({ batch, state: await readJson(path.join(sourceDir, 'batches', batch, 'full-scan-state.json'), null) });
    }
  }
  const keys = Array.isArray(index?.entries) ? index.entries.map((entry) => entry.sourceKey) : [];
  // Content-mode (archive) reports carry no per-type counts; the index is the
  // recorded truth for what was inventoried.
  const typeCounts = {};
  for (const entry of Array.isArray(index?.entries) ? index.entries : []) typeCounts[entry.contentType] = (typeCounts[entry.contentType] ?? 0) + 1;
  return {
    projectExists: await exists(path.join(root, 'project.json')),
    runs,
    latest,
    report,
    indexEntries: keys.length,
    duplicateIndexKeys: keys.length - new Set(keys).size,
    typeCounts,
    indexKeys: keys,
    batches,
    fullStateFiles
  };
}

// ---------------------------------------------------------------------------
// App lifecycle (Xvfb in a rootfs chroot, app native so /proc exists)
// ---------------------------------------------------------------------------

let child = null;
let cdp = null;

async function writeSessionScript() {
  // On a normal host (--rootfs=/), run Xvfb from PATH with the host's own X11
  // libraries, like the bounded-scan and guided suites. Chrooting into / and
  // mounting a disposable /dev there would hide the host devices.
  if (rootfs === '/') {
    const native = [
      '#!/bin/bash',
      'set -e',
      'APP=' + JSON.stringify(appDir),
      'W=' + JSON.stringify(work),
      'mkdir -p "$W/home" "$W/datahome" "$W/config" "$W/run"',
      'chmod 700 "$W/run"',
      'rm -rf "$W/config"; mkdir -p "$W/config"',
      'Xvfb :' + DISPLAY_NUMBER + ' -screen 0 1366x900x24 -nolisten unix -nolisten local -listen tcp -ac >"$W/xvfb.log" 2>&1 &',
      'echo $! >"$W/xvfb.pid"',
      'for i in $(seq 1 80); do (exec 3<>/dev/tcp/127.0.0.1/' + (6000 + DISPLAY_NUMBER) + ') 2>/dev/null && { exec 3>&-; break; }; sleep 0.25; done',
      'if ! (exec 3<>/dev/tcp/127.0.0.1/' + (6000 + DISPLAY_NUMBER) + ') 2>/dev/null; then echo XVFB_FAILED; cat "$W/xvfb.log"; exit 1; fi',
      'export XDG_DATA_HOME="$W/datahome" XDG_CONFIG_HOME="$W/config" XDG_RUNTIME_DIR="$W/run" QMS_FILES_ROOT="$W/files"',
      'export DISPLAY=127.0.0.1:' + DISPLAY_NUMBER,
      'exec env QMS_ISOLATED_TEST=1 "$APP/qortal-migration-studio" --qms-isolated-test --no-sandbox --disable-gpu --disable-dev-shm-usage --remote-debugging-port=' + CDP_PORT + ' --remote-allow-origins=* >"$W/app.log" 2>&1'
    ].join('\n');
    await writeFile(sessionScript, native + '\n', { mode: 0o755 });
    return;
  }
  const script = [
    '#!/bin/bash',
    'set -e',
    'R=' + JSON.stringify(rootfs),
    'APP=' + JSON.stringify(appDir),
    'W=' + JSON.stringify(work),
    'mkdir -p "$W/home" "$W/datahome" "$W/config" "$W/run"',
    'chmod 700 "$W/run"',
    'rm -rf "$W/config"; mkdir -p "$W/config"',
    'rm -f "$R/tmp/.X99-lock" "$R/tmp/.X11-unix/X99"',
    'unshare --kill-child=TERM -rmpf bash -c \'',
    '  R="\'"$R"\'"',
    '  mkdir -p "$R/tmp/.X11-unix" "$R/var/lib/xkb"',
    '  mount -t tmpfs -o mode=755 tmpfs "$R/dev" 2>/dev/null || true',
    '  exec /usr/sbin/chroot "$R" /usr/bin/Xvfb :99 -screen 0 1366x900x24 -nolisten unix -nolisten local -listen tcp -ac',
    '\' >"$W/xvfb.log" 2>&1 &',
    'echo $! >"$W/xvfb.pid"',
    'for i in $(seq 1 80); do (exec 3<>/dev/tcp/127.0.0.1/6099) 2>/dev/null && { exec 3>&-; break; }; sleep 0.25; done',
    'if ! (exec 3<>/dev/tcp/127.0.0.1/6099) 2>/dev/null; then echo XVFB_FAILED; cat "$W/xvfb.log"; exit 1; fi',
    'export XDG_DATA_HOME="$W/datahome" XDG_CONFIG_HOME="$W/config" XDG_RUNTIME_DIR="$W/run" QMS_FILES_ROOT="$W/files"',
    'export DISPLAY=127.0.0.1:99',
    'LIBS="$APP"',
    'exec env QMS_ISOLATED_TEST=1 LD_LIBRARY_PATH="$LIBS:$APP" "$APP/qortal-migration-studio" --qms-isolated-test --no-sandbox --disable-gpu --disable-dev-shm-usage --remote-debugging-port=' + CDP_PORT + ' --remote-allow-origins=* >"$W/app.log" 2>&1'
  ].join('\n');
  await writeFile(sessionScript, script + '\n', { mode: 0o755 });
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.nextId = 1;
    this.pending = new Map();
    this.exceptions = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('close', () => {
      for (const pending of this.pending.values()) pending.reject(new Error('CDP connection closed'));
      this.pending.clear();
    });
    this.ws.addEventListener('message', (event) => {
      let message;
      try { message = JSON.parse(String(event.data)); } catch { return; }
      if (message.id && this.pending.has(message.id)) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
        else pending.resolve(message.result);
      } else if (message.method === 'Runtime.exceptionThrown') {
        this.exceptions.push(message.params?.exceptionDetails?.text ?? 'exception');
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('CDP timeout: ' + method));
      }, 30000);
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); }
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      throw new Error('renderer evaluate failed: ' + (result.exceptionDetails.exception?.description ?? result.exceptionDetails.text));
    }
    return result.result?.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

async function waitForHttp(url, timeoutMs = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch {}
    await sleep(300);
  }
  throw new Error('timed out waiting for ' + url);
}

async function connectCdp() {
  await waitForHttp('http://127.0.0.1:' + CDP_PORT + '/json/list');
  const started = Date.now();
  let page = null;
  while (Date.now() - started < 60000) {
    try {
      const targets = await waitForHttp('http://127.0.0.1:' + CDP_PORT + '/json/list', 5000);
      page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl) ?? null;
      if (page) break;
    } catch {}
    await sleep(250);
  }
  if (!page) throw new Error('no page target in CDP list');
  const connection = new Cdp(page.webSocketDebuggerUrl);
  await connection.ready;
  await connection.send('Runtime.enable');
  return connection;
}

async function startApp() {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await writeSessionScript();
      child = spawn('bash', [sessionScript], { detached: true, stdio: 'ignore', env: { ...process.env } });
      cdp = await connectCdp();
      await waitFor(cdp, 'document.querySelector("[data-testid=app-shell]") !== null', 'app shell', 90000);
      return;
    } catch (error) {
      lastError = error;
      stage('app start attempt ' + attempt + ' failed', { error: String(error?.message ?? error) });
      await stopApp().catch(() => {});
      await sleep(1500 + attempt * 1000);
    }
  }
  throw lastError ?? new Error('packaged app did not start');
}

async function waitForNoApp(timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    let pids = '';
    try {
      pids = execFileSync('pgrep', ['-f', '^' + appDir + '/qortal-migration-studio'], { encoding: 'utf8' }).trim();
    } catch {}
    if (pids === '') return true;
    await sleep(250);
  }
  return false;
}

async function stopApp() {
  if (cdp) {
    await Promise.race([cdp.evaluate('window.close()').catch(() => {}), sleep(2000)]);
    cdp.close();
    cdp = null;
  }
  if (child) {
    try { process.kill(-child.pid, 'SIGTERM'); } catch {}
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 8000);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
    });
    child = null;
  }
  try { execFileSync('pkill', ['-f', '^' + appDir + '/qortal-migration-studio'], { stdio: 'ignore' }); } catch {}
  try { process.kill(Number(await readFile(path.join(work, 'xvfb.pid'), 'utf8')), 'SIGTERM'); } catch {}
  // The packaged app is single-instance. Starting the next session before the
  // previous process is gone makes the new instance exit immediately, which
  // looks like a product failure. Prove the old process group is gone first.
  if (!(await waitForNoApp(25000))) {
    stage('app did not exit after stop', { appDir });
  }
  await sleep(800);
}

// ---------------------------------------------------------------------------
// Guided-studio steps
// ---------------------------------------------------------------------------

const projects = {};

async function startSelection(key, content) {
  await openProject(cdp, projects[key].name);
  await chooseContent(cdp, content);
  await checkSelectedContent(cdp);
}

function settled(key, options) {
  return waitWorkflowSettled(cdp, dataRoot, projects[key].projectId, options);
}

function runsOf(state, kind, runState) {
  return state.runs.filter((run) => run.kind === kind && (!runState || run.state === runState));
}

async function waitRunState(projectId, kind, runState, timeoutMs = 120000) {
  const started = Date.now();
  let state = null;
  while (Date.now() - started < timeoutMs) {
    state = await projectState(projectId);
    const run = state.runs.find((entry) => entry.kind === kind && entry.state === runState);
    if (run) return { state, run };
    await sleep(500);
  }
  throw new Error('no ' + kind + ' run reached ' + runState + ': ' + JSON.stringify(state?.runs.map((run) => [run.kind, run.state])));
}

async function waitFullContentCheckpoint(projectId, timeoutMs = 120000) {
  // Pause only after the full scan has a durable content cursor. Pausing at
  // 'connect' produces a checkpoint without full-scan-state.json, which does
  // not prove the interrupted-archive case.
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const state = await projectState(projectId);
    const full = state.fullStateFiles[0]?.state ?? null;
    if (full && Number(full.contentProcessed ?? 0) > 0) return state;
    await sleep(250);
  }
  throw new Error('full archive read did not reach a content checkpoint');
}

async function waitVisible(text, label, timeoutMs = 120000) {
  return waitFor(cdp, 'document.body.innerText.includes(' + JSON.stringify(text) + ')', label ?? text, timeoutMs);
}

async function stepAlert(timeoutMs = 90000) {
  return waitFor(cdp, '(() => { const alert = document.querySelector(".guided-main [role=alert]"); return alert ? alert.innerText : false; })()', 'visible error', timeoutMs);
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

const evidence = {
  schema: 'qms-packaged-functional-acceptance@1',
  startedAt: new Date().toISOString(),
  environment: { appDir, rootfs, work },
  controls: {}
};

const results = {};
const failures = [];

async function record(name, label, body) {
  if (wanted && !wanted.has(name)) {
    results[name] = { control: label, status: 'SKIPPED' };
    return;
  }
  try {
    const value = await body();
    results[name] = { control: label, ...value, status: 'PASS' };
    stage(name + ' PASS');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    results[name] = { control: label, status: 'FAIL', error: message, rendererExceptions: cdp?.exceptions ?? [] };
    failures.push(name + ': ' + message);
    const visible = await cdp?.evaluate('document.body?.innerText').catch(() => null);
    stage(name + ' FAIL', { error: message, visible: visible?.slice(0, 4500) });
  }
}

async function main() {
  await rm(work, { recursive: true, force: true });
  await mkdir(dataHome, { recursive: true });

  const small = await startWordpressFixtureServer({ data: createFixtureData() });
  const medium = await startWordpressFixtureServer({
    data: createLargeFixtureData({ posts: 1200, media: 600, categories: 60, tags: 12 }),
    // Slow enough that Pause safely and Cancel reach a running archive read
    // (the guided archive read skips taxonomy and media enumeration).
    delayMs: 1500
  });
  const badHtml = await startBadHtmlServer();
  const hanging = await startHangingPostsServer();
  // NASA-shaped source: its REST API returns fewer rows than per_page even
  // though X-WP-Total advertises tens of thousands. A three-item quick scan
  // must still index three.
  const shortPage = await startWordpressFixtureServer({
    data: createLargeFixtureData({ posts: 35_600, media: 60, categories: 20, tags: 5 }),
    partialPages: { posts: 0.45 }
  });

  const seed = async (key, server, options) => {
    projects[key] = await seedProject(server.url, options);
    return projects[key];
  };

  try {
    await seed('A', small, { name: 'Functional A quick', qdnName: 'FunctionalAQuick', contentTypes: ['post'] });
    await seed('B', small, { name: 'Functional B confirm', qdnName: 'FunctionalBConfirm', contentTypes: ['post'], batchSize: 3 });
    await seed('C', small, { name: 'Functional C full', qdnName: 'FunctionalCFull', contentTypes: ['post', 'page'] });
    await seed('D', medium, { name: 'Functional D pause', qdnName: 'FunctionalDPause', contentTypes: ['post'], batchSize: 300 });
    await seed('E', medium, { name: 'Functional E cancel', qdnName: 'FunctionalECancel', contentTypes: ['post'], batchSize: 300 });
    await seed('F', medium, { name: 'Functional F restart', qdnName: 'FunctionalFRestart', contentTypes: ['post'], batchSize: 300 });
    await seed('G1', small, { name: 'Functional G1 connection', qdnName: 'FunctionalG1Conn', step: 0, sourceUrl: 'http://127.0.0.1:9' });
    await seed('G2', badHtml, { name: 'Functional G2 invalid', qdnName: 'FunctionalG2Invalid', step: 0 });
    await seed('G3', hanging, { name: 'Functional G3 timeout', qdnName: 'FunctionalG3Timeout', contentTypes: ['post'], sourceExtra: { timeoutMs: 1200 } });
    await seed('G4', small, { name: 'Functional G4 engine', qdnName: 'FunctionalG4Engine', contentTypes: ['post'] });
    await seed('I', small, { name: 'Functional I plan review', qdnName: 'FunctionalIPlanReview', contentTypes: ['post'], batchSize: 3 });
    await seed('J', shortPage, { name: 'Functional J short page', qdnName: 'FunctionalJShortPage', contentTypes: ['post'], batchSize: 3 });

    evidence.projects = projects;
    evidence.fixtures = { small: small.url, medium: medium.url, badHtml: badHtml.url, hanging: hanging.url };
    stage('fixtures and projects ready');

    // ---------------- Session 1: A, B, C, I, J ----------------
    await startApp();
    await record('A', 'Try a few recent items indexes the selection with dependencies', async () => {
      await startSelection('A', { mode: 'sample', limit: 5, posts: true, pages: false });
      const { state: job, text } = await settled('A');
      if (job.status !== 'review') throw new Error('selection did not reach review: ' + job.status + ' ' + (job.error?.message ?? ''));
      if (!text.includes('Ready to review')) throw new Error('review state is not visible: ' + text.slice(0, 600));
      const state = await projectState(projects.A.projectId);
      const completed = runsOf(state, 'source.discover', 'completed');
      if (completed.length !== 1) throw new Error('expected one completed discovery run, saw ' + completed.length);
      if (!state.latest || state.latest.mode !== 'quick') throw new Error('latest scan is not quick: ' + JSON.stringify(state.latest?.mode));
      const counts = state.report?.counts ?? {};
      if (Number(counts.posts) !== 3) throw new Error('expected 3 indexed posts, saw ' + counts.posts);
      if (Number(counts.categories) + Number(counts.tags) < 1) throw new Error('no referenced taxonomy indexed');
      if (Number(counts.media) < 1) throw new Error('no referenced media dependency indexed');
      if (state.duplicateIndexKeys !== 0) throw new Error('duplicate index keys: ' + state.duplicateIndexKeys);
      if (job.total !== 3) throw new Error('workflow selected ' + job.total + ' items instead of 3');
      return { outcome: 'completed', ui: text.slice(0, 600), run: completed[0].id, latest: { mode: state.latest.mode, batchId: state.latest.batchId, counts, scope: state.latest.scope }, indexEntries: state.indexEntries, duplicateIndexKeys: state.duplicateIndexKeys };
    });

    await record('B', 'Selection review shows a ready three-item plan', async () => {
      await startSelection('B', { mode: 'sample', limit: 5, posts: true, pages: false });
      const { state: job, text } = await settled('B');
      if (job.status !== 'review') throw new Error('selection did not reach review: ' + job.status + ' ' + (job.error?.message ?? ''));
      const plan = job.preview;
      if (!plan) throw new Error('no plan preview recorded');
      if (Number(plan.stats?.selected) !== 3) throw new Error('plan did not select 3 items: ' + JSON.stringify(plan.stats));
      if (plan.status !== 'ready') throw new Error('plan status is ' + plan.status + ': ' + JSON.stringify(plan.errors ?? []));
      if (!/Next group\s*3 items/.test(text)) throw new Error('plan summary is not visible: ' + text.slice(0, 800));
      const state = await projectState(projects.B.projectId);
      if (runsOf(state, 'source.discover', 'completed').length !== 1) throw new Error('expected one completed discovery run');
      return { planStatus: plan.status, selected: plan.stats.selected, ui: text.slice(0, 800), latest: { mode: state.latest?.mode, counts: state.report?.counts } };
    });

    await record('C', 'Whole archive on a small fixture', async () => {
      await startSelection('C', { mode: 'archive', posts: true, pages: true });
      const { state: job, text } = await settled('C', { timeoutMs: 300000 });
      if (job.status !== 'review') throw new Error('archive read did not reach review: ' + job.status + ' ' + (job.error?.message ?? ''));
      const state = await projectState(projects.C.projectId);
      if (runsOf(state, 'source.discover', 'completed').length !== 1) throw new Error('expected one completed discovery run');
      // The guided whole-archive read is the engine's 'content' inventory: every
      // selected post/page, with referenced (not enumerated) dependencies.
      if (state.latest?.mode !== ARCHIVE_MODE) throw new Error('latest scan is not the archive inventory: ' + state.latest?.mode);
      const counts = state.typeCounts;
      if (Number(counts.post) !== 3 || Number(counts.page) !== 2 || state.indexEntries !== 5) {
        throw new Error('unexpected archive inventory: ' + JSON.stringify(counts));
      }
      if (state.duplicateIndexKeys !== 0) throw new Error('duplicate index keys: ' + state.duplicateIndexKeys);
      if (job.total !== 5) throw new Error('workflow selected ' + job.total + ' items instead of 5');
      return { outcome: 'completed', counts, latest: { mode: state.latest.mode, batchId: state.latest.batchId }, ui: text.slice(0, 400) };
    });

    await record('I', 'Review entry: one plan.create, no stale error (BUG-005)', async () => {
      await startSelection('I', { mode: 'sample', limit: 5, posts: true, pages: false });
      const { state: job } = await settled('I');
      if (job.status !== 'review') throw new Error('selection did not reach review: ' + job.status + ' ' + (job.error?.message ?? ''));
      // Let the renderer poll a few more times: the old bug rendered a second
      // plan.create error beside a ready plan after review appeared.
      await sleep(4000);
      const body = await visibleText(cdp);
      const state = await projectState(projects.I.projectId);
      const planRuns = runsOf(state, 'plan.create');
      const planError = /Another plan\.create[^\n]*/.exec(body)?.[0] ?? null;
      if (job.preview?.status !== 'ready') throw new Error('plan status is ' + job.preview?.status);
      if (Number(job.preview?.stats?.selected) !== 3) throw new Error('plan did not select 3 items');
      if (planError) throw new Error('stale plan.create error rendered: ' + planError);
      if (/Planning failed|This step needs attention/.test(body)) throw new Error('failure banner rendered next to a ready plan');
      if (planRuns.length !== 1) throw new Error('expected exactly one plan.create run, saw ' + planRuns.length);
      return { planStatus: job.preview.status, planRuns: planRuns.length, ui: body.slice(0, 700), stalePlanError: null };
    });

    await record('J', 'NASA-shaped short page still fills the requested window', async () => {
      const requestsBefore = shortPage.requests.length;
      await startSelection('J', { mode: 'sample', limit: 5, posts: true, pages: false });
      const { state: job, text } = await settled('J');
      const state = await projectState(projects.J.projectId);
      const postRequests = shortPage.requests.slice(requestsBefore).filter((request) => request.path.endsWith('/wp-json/wp/v2/posts'));
      const result = {
        workflowStatus: job.status,
        total: job.total,
        counts: state.report?.counts ?? null,
        scope: state.report?.scope ?? null,
        postRequests: postRequests.map((request) => ({ per_page: request.query.per_page, page: request.query.page })),
        ui: text.slice(0, 600)
      };
      if (job.status !== 'review') throw new Error('short-page selection did not reach review: ' + JSON.stringify(result));
      if (Number(state.report?.counts?.posts) !== 5) throw new Error('short-page source indexed ' + state.report?.counts?.posts + ' posts instead of 5: ' + JSON.stringify(result));
      if (job.total !== 5) throw new Error('workflow selected ' + job.total + ' items instead of 5');
      if (postRequests.length !== 1 || postRequests[0].query.per_page !== '100') {
        throw new Error('quick scan did not request one full page: ' + JSON.stringify(result));
      }
      return result;
    });
    await stopApp();

    // ---------------- Session 2: D, E, F ----------------
    await startApp();
    await record('D', 'Pause safely then Continue saved work', async () => {
      await startSelection('D', { mode: 'archive', posts: true, pages: false });
      await waitFullContentCheckpoint(projects.D.projectId);
      await waitRunning(cdp);
      const beforePause = medium.requests.filter((request) => request.path.endsWith('/wp-json/wp/v2/posts')).length;
      await click(cdp, 'Pause safely');
      const { state: pausedJob } = await settled('D', { accept: ['paused'], timeoutMs: 120000 });
      const { state: pausedState, run: pausedRun } = await waitRunState(projects.D.projectId, 'source.discover', 'paused');
      const pausedBatch = pausedState.fullStateFiles[0]?.batch ?? null;
      if (!pausedBatch) throw new Error('no archive checkpoint (full-scan-state.json) at pause');
      await waitVisible('Continue saved work');
      await click(cdp, 'Continue saved work');
      const { state: job } = await settled('D', { timeoutMs: 300000, accept: ['review', 'failed', 'cancelled'] });
      if (job.status !== 'review') throw new Error('continue did not complete: ' + job.status + ' ' + (job.error?.message ?? ''));
      const state = await projectState(projects.D.projectId);
      const completed = runsOf(state, 'source.discover', 'completed');
      if (completed.length !== 1) throw new Error('expected one completed discovery run after resume, saw ' + completed.length);
      // Continue resumes the paused run from its checkpoint: the paused run is
      // marked resumed into the completing run, which finishes the same batch.
      const original = state.runs.find((run) => run.id === pausedRun.id);
      if (original?.state !== 'resumed' || original.resumedInto !== completed[0].id) {
        throw new Error('continue did not resume the paused run: ' + JSON.stringify(original));
      }
      if (state.latest?.batchId !== pausedBatch) throw new Error('resume finished batch ' + state.latest?.batchId + ' instead of checkpoint ' + pausedBatch);
      if (state.latest?.mode !== ARCHIVE_MODE) throw new Error('resumed scan is not the archive inventory: ' + state.latest?.mode);
      if (Number(state.typeCounts.post) !== 1200 || state.indexEntries !== 1200) throw new Error('resumed index has ' + state.indexEntries + ' entries: ' + JSON.stringify(state.typeCounts));
      if (state.duplicateIndexKeys !== 0) throw new Error('resume duplicated ' + state.duplicateIndexKeys + ' index keys');
      const afterResume = medium.requests.filter((request) => request.path.endsWith('/wp-json/wp/v2/posts')).length;
      return { outcome: 'completed', pausedMessage: pausedJob.message, pausedRun: pausedRun.id, resumedRun: completed[0].id, batch: pausedBatch, postsRequestsBeforePause: beforePause, postsRequestsAfterResume: afterResume, counts: state.typeCounts, duplicates: state.duplicateIndexKeys };
    });

    await record('E', 'Cancel this operation', async () => {
      await startSelection('E', { mode: 'archive', posts: true, pages: false });
      await waitRunning(cdp);
      await click(cdp, 'Cancel this operation');
      await settled('E', { accept: ['cancelled'], timeoutMs: 120000 });
      await waitVisible('This selection was cancelled.', 'cancel acknowledgement');
      const { state } = await waitRunState(projects.E.projectId, 'source.discover', 'cancelled', 60000);
      if (!state.projectExists) throw new Error('project was not preserved');
      const cancelled = state.runs.find((run) => run.kind === 'source.discover' && run.state === 'cancelled');
      if (state.latest?.runId && state.latest.runId === cancelled?.id) throw new Error('cancelled run became latest');
      return { cancelled: true, projectExists: state.projectExists, latestBeforeCancel: state.latest?.batchId ?? null };
    });

    await record('F', 'Interrupted archive checkpoint survives restart, then an independent recent-items selection', async () => {
      await startSelection('F', { mode: 'archive', posts: true, pages: false });
      await waitFullContentCheckpoint(projects.F.projectId);
      await waitRunning(cdp);
      await click(cdp, 'Pause safely');
      await settled('F', { accept: ['paused'], timeoutMs: 120000 });
      const { state: pausedState, run: pausedRun } = await waitRunState(projects.F.projectId, 'source.discover', 'paused');
      const pausedBatch = pausedState.fullStateFiles[0] ?? null;
      if (!pausedBatch) throw new Error('no full-scan-state.json before restart');

      await stopApp();
      await startApp();
      await openProject(cdp, projects.F.name);
      await waitVisible('Continue saved work', 'saved work after restart');
      const afterRestart = await workflowState(dataRoot, projects.F.projectId);
      if (afterRestart?.status !== 'paused' || afterRestart?.config?.mode !== 'archive') throw new Error('archive checkpoint not offered after restart: ' + JSON.stringify({ status: afterRestart?.status, mode: afterRestart?.config?.mode }));
      await click(cdp, 'Review selection');
      await chooseContent(cdp, { mode: 'sample', limit: 5, posts: true, pages: false });
      await checkSelectedContent(cdp);
      const { state: job } = await settled('F', { accept: ['review', 'failed', 'cancelled'] });
      if (job.status !== 'review') throw new Error('new recent-items selection failed while an archive checkpoint existed: ' + job.status + ' ' + (job.error?.message ?? ''));
      const state = await projectState(projects.F.projectId);
      const quick = state.runs.find((run) => run.kind === 'source.discover' && run.state === 'completed' && run.meta?.mode === 'quick');
      if (!quick) throw new Error('no completed quick run');
      if (state.latest?.mode !== 'quick') throw new Error('latest is not the new quick scan');
      const stillPaused = state.runs.find((run) => run.id === pausedRun.id);
      if (stillPaused?.state !== 'paused') throw new Error('archive checkpoint changed state: ' + stillPaused?.state);
      if (!state.fullStateFiles.some((entry) => entry.batch === pausedBatch.batch)) throw new Error('archive checkpoint file disappeared');
      if (Number(state.report?.counts?.posts) !== 5) throw new Error('quick scan indexed ' + state.report?.counts?.posts + ' posts');
      return { quickRun: quick.id, quickMode: state.latest.mode, quickCounts: state.report?.counts, pausedRunStillPaused: true, fullCheckpointPreserved: pausedBatch.batch, afterRestart: { status: afterRestart.status, message: afterRestart.message } };
    });
    await stopApp();

    // ---------------- Session 3: G failure paths ----------------
    await startApp();
    await record('G1', 'Connection failure is visible', async () => {
      await openProject(cdp, projects.G1.name);
      await setField(cdp, 'WordPress website address', 'http://127.0.0.1:9');
      await click(cdp, 'Connect and continue');
      const alert = await stepAlert(60000);
      if (!/SOURCE_|Connection failed|Could not reach|Could not connect/i.test(alert)) throw new Error('no actionable connection error: ' + alert.slice(0, 400));
      const stillOnWebsite = await cdp.evaluate('document.body.innerText.includes("Which website would you like to bring to Qortal?")');
      if (!stillOnWebsite) throw new Error('a failed connection left the Website step');
      return { alert };
    });

    await record('G2', 'Invalid source is visible', async () => {
      await openProject(cdp, projects.G2.name);
      await setField(cdp, 'WordPress website address', badHtml.url);
      await click(cdp, 'Connect and continue');
      const alert = await stepAlert(60000);
      if (!/SOURCE_|not a WordPress|invalid|non-JSON response|Could not connect/i.test(alert)) throw new Error('no actionable invalid-source error: ' + alert.slice(0, 400));
      const stillOnWebsite = await cdp.evaluate('document.body.innerText.includes("Which website would you like to bring to Qortal?")');
      if (!stillOnWebsite) throw new Error('an invalid source left the Website step');
      return { alert };
    });

    await record('G3', 'API timeout is visible in the review step', async () => {
      await startSelection('G3', { mode: 'sample', limit: 5, posts: true, pages: false });
      const { state: job } = await settled('G3', { accept: ['failed', 'review', 'cancelled'], timeoutMs: 90000 });
      if (job.status !== 'failed') throw new Error('timeout selection did not fail: ' + job.status);
      await waitVisible('This step needs attention', 'step attention banner', 30000);
      const alert = await stepAlert(30000);
      if (!/SOURCE_TIMEOUT|timed out/i.test(alert)) throw new Error('error is not a timeout: ' + alert.slice(0, 400));
      await waitVisible('Continue saved work', 'continue control beside the error', 30000);
      return { error: job.error ?? null, alert };
    });

    await record('G4', 'Engine failure is visible', async () => {
      await openProject(cdp, projects.G4.name);
      await chooseContent(cdp, { mode: 'sample', limit: 5, posts: true, pages: false });
      const pids = execFileSync('pgrep', ['-f', 'resources/engine/bin/qms-host.js'], { encoding: 'utf8' }).trim().split(/\s+/).filter(Boolean);
      if (pids.length === 0) throw new Error('engine host process not found');
      for (const pid of pids) { try { process.kill(Number(pid), 'SIGKILL'); } catch {} }
      await sleep(1200);
      await checkSelectedContent(cdp);
      const alert = await stepAlert(60000);
      if (!/Engine host|not running|closed/i.test(alert)) throw new Error('unexpected engine error: ' + alert.slice(0, 400));
      return { error: alert };
    });
    await stopApp();
  } finally {
    await small.close().catch(() => {});
    await medium.close().catch(() => {});
    await badHtml.close().catch(() => {});
    await hanging.close().catch(() => {});
    await shortPage.close().catch(() => {});
  }
}

try {
  await main();
  evidence.controls = results;
  evidence.failures = failures;
  evidence.status = failures.length === 0 ? 'pass' : 'fail';
  evidence.finishedAt = new Date().toISOString();
  await mkdir(work, { recursive: true });
  await writeFile(outFile, JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify({ status: evidence.status, out: outFile, failures }, null, 2));
  if (evidence.status !== 'pass') process.exit(1);
} catch (error) {
  evidence.controls = results;
  evidence.failures = failures;
  evidence.status = 'fail';
  evidence.fatal = error instanceof Error ? (error.stack ?? error.message) : String(error);
  evidence.finishedAt = new Date().toISOString();
  await mkdir(work, { recursive: true }).catch(() => {});
  await writeFile(outFile, JSON.stringify(evidence, null, 2) + '\n').catch(() => {});
  await stopApp().catch(() => {});
  console.error(JSON.stringify({ status: 'fail', out: outFile, fatal: evidence.fatal }, null, 2));
  process.exit(1);
}
