#!/usr/bin/env node
/**
 * Real packaged-Electron acceptance test for bounded source scans and
 * pause/resume (owner report: a NASA-scale site started an unbounded crawl).
 *
 * Seeds a NASA-shaped WordPress fixture (36,000 posts, 250,000 media,
 * 2,053 categories) and drives the *packaged* app through the UI over CDP:
 *
 *  A. Choosing "Try a few recent items" and continuing to the destination step
 *     must not start any crawl: the fixture records zero content requests.
 *  B. "Check selected content" completes a bounded quick scan with one content
 *     page and only referenced taxonomy/media lookups (asserted from the
 *     server log).
 *  C. A second project pauses safely at a durable boundary, the app quits,
 *     restarts and "Continue saved work" resumes from the checkpoint without
 *     re-fetching a completed page.
 *
 * The GUI runs in an isolated Debian rootfs with Xvfb (no host package or
 * display changes). CDP is bound to 127.0.0.1 only for the duration of the run.
 */
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../lib/engine/index.js';
import { fixedDiskProbe } from '../../lib/engine/disk.js';
import { GIB } from '../../lib/engine/config.js';
import { createLargeFixtureData, startWordpressFixtureServer } from '../../test-support/wordpress/fixtureServer.js';
import {
  checkSelectedContent,
  chooseContent,
  click,
  openProject,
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
const work = path.resolve(argument('work', '/tmp/qms-packaged-bounded-scan'));
const dataHome = path.join(work, 'datahome');
const dataRoot = path.join(dataHome, 'qortal-migration-studio');
const outFile = path.resolve(argument('out', path.join(work, 'packaged-bounded-scan-e2e.json')));
const sessionScript = path.join(work, 'session.sh');
const CDP_PORT = Number(argument('port', '9334'));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stage = (label, extra) => process.stderr.write('[stage] ' + label + (extra ? ' ' + JSON.stringify(extra) : '') + '\n');

function shellQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}

function fixtureRequestCounts(server) {
  const posts = server.requests.filter((request) => request.path.endsWith('/wp-json/wp/v2/posts'));
  const categories = server.requests.filter((request) => request.path.endsWith('/wp-json/wp/v2/categories'));
  const tags = server.requests.filter((request) => request.path.endsWith('/wp-json/wp/v2/tags'));
  const media = server.requests.filter((request) => request.path.endsWith('/wp-json/wp/v2/media'));
  return {
    total: server.requests.length,
    posts: posts.length,
    postPages: posts.map((request) => request.query.page ?? null),
    postPerPage: posts.map((request) => request.query.per_page ?? null),
    categories: categories.length,
    categoryIncludesOnly: categories.every((request) => Boolean(request.query.include)),
    tags: tags.length,
    tagIncludesOnly: tags.every((request) => Boolean(request.query.include)),
    media: media.length,
    mediaIncludesOnly: media.every((request) => Boolean(request.query.include))
  };
}

async function seedProject(server, name, qdnName) {
  const engine = createEngine({ dataRoot, diskProbe: fixedDiskProbe(10 * GIB) });
  try {
    const project = await engine.projects.create({
      name,
      source: { adapter: 'wordpress', baseUrl: server.url },
      target: { qdnName, siteName: name },
      settings: {
        fixture: true,
        disk: { reserveBytes: 0, maxBytesPerRun: 0 },
        // A returning user's unfinished selection: the project opens on the
        // Content step of the guided studio.
        guidedDraft: { contentTypes: ['post'], batchSize: 15, form: { step: 1, title: name, qortalName: qdnName, description: '', pendingSelection: true } }
      }
    });
    return { projectId: project.id, siteId: project.siteId, name };
  } finally {
    await engine.close().catch(() => {});
  }
}

async function writeSessionScript() {
  // On a normal CI host, use its native X11/runtime libraries. Mounting a
  // disposable /dev on rootfs=/ would hide the very host devices being bound.
  if (rootfs === '/') {
    const script = [
      'set -e',
      'W=' + shellQuote(work),
      'APP=' + shellQuote(appDir),
      'mkdir -p "$W/config"',
      'rm -rf "$W/config"; mkdir -p "$W/config"',
      'export XDG_DATA_HOME=' + shellQuote(dataHome),
      'export XDG_CONFIG_HOME="$W/config" QMS_FILES_ROOT="$W/files"',
      'export DISPLAY=127.0.0.1:99 QMS_ISOLATED_TEST=1',
      'Xvfb :99 -screen 0 1366x900x24 -nolisten unix -nolisten local -listen tcp -ac >"$W/xvfb.log" 2>&1 &',
      'for i in $(seq 1 80); do (echo >/dev/tcp/127.0.0.1/6099) 2>/dev/null && break; sleep 0.2; done',
      '(echo >/dev/tcp/127.0.0.1/6099) 2>/dev/null || { cat "$W/xvfb.log"; exit 1; }',
      'exec "$APP/qortal-migration-studio" --qms-isolated-test --no-sandbox --disable-gpu --disable-dev-shm-usage --remote-debugging-port=' + CDP_PORT + ' --remote-allow-origins=* >"$W/app.log" 2>&1'
    ].join('\n');
    await writeFile(sessionScript, script + '\n', { mode: 0o755 });
    return;
  }
  const inner = [
    'set -e',
    'export XDG_DATA_HOME=/mnt/datahome',
    'export XDG_CONFIG_HOME=/home/qms/.config QMS_FILES_ROOT=/mnt/datahome/files',
    'export DISPLAY=127.0.0.1:99',
    'export ELECTRON_DISABLE_SECURITY_WARNINGS=1 QMS_ISOLATED_TEST=1',
    'Xvfb :99 -screen 0 1366x900x24 -nolisten unix -nolisten local -listen tcp -ac >/tmp/xvfb.log 2>&1 &',
    'for i in $(seq 1 60); do (echo >/dev/tcp/127.0.0.1/6099) 2>/dev/null && break; sleep 0.2; done',
    '(echo >/dev/tcp/127.0.0.1/6099) 2>/dev/null || { echo XVFB_FAILED; cat /tmp/xvfb.log; exit 1; }',
    'exec /opt/qms-e2e/app/qortal-migration-studio --qms-isolated-test --no-sandbox --disable-gpu --disable-dev-shm-usage --remote-debugging-port=' + CDP_PORT + ' --remote-allow-origins=* >/tmp/app.log 2>&1'
  ].join('\n');
  const outer = [
    'set -e',
    'R="$ROOTFS"',
    'APP_DIR="$APP_DIR"',
    'DATA_HOME="$DATA_HOME"',
    'mkdir -p "$DATA_HOME"',
    'mount -t proc proc "$R/proc" 2>/dev/null || true',
    'mount -t tmpfs -o mode=755 tmpfs "$R/dev" 2>/dev/null || true',
    'for d in null zero full random urandom tty ptmx; do',
    '  [ -e "$R/dev/$d" ] || touch "$R/dev/$d"',
    '  chmod 666 "$R/dev/$d" 2>/dev/null || true',
    '  mount --bind "/dev/$d" "$R/dev/$d" 2>/dev/null || true',
    'done',
    'mkdir -p "$R/dev/pts" "$R/dev/shm" "$R/opt/qms-e2e/app" "$R/mnt/datahome" "$R/home/qms/.config" "$R/tmp/.X11-unix"',
    'mount -t tmpfs -o mode=1777 tmpfs "$R/dev/shm" 2>/dev/null || true',
    'mount -t devpts devpts "$R/dev/pts" 2>/dev/null || true',
    'mount --bind "$APP_DIR" "$R/opt/qms-e2e/app"',
    'mount --bind "$DATA_HOME" "$R/mnt/datahome"',
    'rm -f "$R/tmp/.X99-lock" "$R/tmp/.X11-unix/X99" "$R/tmp/app.log" "$R/tmp/xvfb.log"',
    'rm -rf "$R/home/qms/.config"',
    'mkdir -p "$R/home/qms/.config"',
    '/usr/sbin/chroot "$R" /bin/bash -c ' + shellQuote(inner)
  ].join('\n');
  await writeFile(sessionScript, outer + '\n', { mode: 0o755 });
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
      this.pending.set(id, { resolve, reject });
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
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Runtime.enable');
  return cdp;
}

async function hasDurableContentPage(projectId) {
  const batches = await readdir(path.join(dataRoot, 'projects', projectId, 'artifacts', 'source', 'wordpress', 'batches'), { withFileTypes: true }).catch(() => []);
  for (const batch of batches) {
    if (!batch.isDirectory()) continue;
    try {
      const state = JSON.parse(await readFile(path.join(dataRoot, 'projects', projectId, 'artifacts', 'source', 'wordpress', 'batches', batch.name, 'quick-scan-state.json'), 'utf8'));
      if (Number(state.pagesByType?.post) >= 1) return true;
    } catch {}
  }
  return false;
}

const DEFAULT_OFFER = '(() => { const label = [...document.querySelectorAll("label")].find((node) => (node.innerText || "").trim() === "Try a few recent items"); const radio = label && label.querySelector("input[type=radio]"); const select = [...document.querySelectorAll("label")].find((node) => (node.innerText || "").trim().startsWith("Number of recent items"))?.querySelector("select"); return { sampleChecked: !!radio && radio.checked, limit: select ? select.value : null }; })()';

async function waitQuickScanCompleted(projectId, timeoutMs = 240000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const latest = JSON.parse(await readFile(path.join(dataRoot, 'projects', projectId, 'artifacts', 'source', 'wordpress', 'latest.json'), 'utf8'));
      if (latest.status === 'completed' && latest.mode === 'quick') return latest;
    } catch {}
    const job = await workflowState(dataRoot, projectId);
    if (job && ['failed', 'cancelled'].includes(job.status)) throw new Error('selection stopped: ' + job.status + ' ' + (job.error?.message ?? ''));
    await sleep(100);
  }
  throw new Error('timed out waiting for bounded scan completion');
}

async function scenarioBoundedScan(cdp, server, project) {
  await openProject(cdp, project.name);
  await waitFor(cdp, '!!document.querySelector("input[name=content-mode]")', 'Content step', 60000);
  const offered = await cdp.evaluate(DEFAULT_OFFER);
  if (!offered.sampleChecked) throw new Error('"Try a few recent items" is not the offered default: ' + JSON.stringify(offered));
  await chooseContent(cdp, { mode: 'sample', limit: 5, posts: true, pages: false });
  const afterContinue = fixtureRequestCounts(server);
  if (afterContinue.posts !== 0) throw new Error('Continue started content requests: ' + afterContinue.posts);

  await checkSelectedContent(cdp);
  const latest = await waitQuickScanCompleted(project.projectId);
  const counts = fixtureRequestCounts(server);
  const { state: job, text } = await waitWorkflowSettled(cdp, dataRoot, project.projectId, { accept: ['review', 'failed', 'cancelled'] });
  if (job.status !== 'review') throw new Error('bounded selection did not reach review: ' + job.status + ' ' + (job.error?.message ?? ''));
  if (counts.posts !== 1) throw new Error('bounded scan must fetch exactly one content page, saw ' + counts.posts);
  if (Number(counts.postPerPage[0]) > 100) throw new Error('per_page is not capped: ' + counts.postPerPage[0]);
  if (!counts.categoryIncludesOnly || !counts.tagIncludesOnly) throw new Error('taxonomy was enumerated instead of included: ' + JSON.stringify(counts));
  if (!counts.mediaIncludesOnly) throw new Error('media library was enumerated instead of included: ' + JSON.stringify(counts));
  if (counts.total > 12) throw new Error('bounded scan exceeded its request budget: ' + counts.total);
  if (job.total !== 5) throw new Error('bounded selection holds ' + job.total + ' items instead of 5');
  const afterReview = fixtureRequestCounts(server);
  if (afterReview.posts !== 1) throw new Error('review fetched more content pages: ' + afterReview.posts);
  return { offered, afterContinue, counts, afterReview, scope: latest.scope ?? null, selected: job.total, ui: text.slice(0, 600) };
}

async function scenarioPause(cdp, server, project) {
  await openProject(cdp, project.name);
  await chooseContent(cdp, { mode: 'sample', limit: 5, posts: true, pages: false });
  await checkSelectedContent(cdp);
  await waitRunning(cdp, 60000);
  const started = Date.now();
  while (!(await hasDurableContentPage(project.projectId))) {
    if (Date.now() - started > 120000) throw new Error('quick scan did not persist its first content page before pause');
    await sleep(100);
  }
  await click(cdp, 'Pause safely');
  const { state: job } = await waitWorkflowSettled(cdp, dataRoot, project.projectId, { accept: ['paused', 'review', 'failed', 'cancelled'], timeoutMs: 120000 });
  if (job.status !== 'paused') throw new Error('Pause safely did not pause the selection: ' + job.status);
  const run = await pausedDiscovery(project.projectId);
  if (!run) throw new Error('no paused source.discover checkpoint after Pause safely');
  await waitFor(cdp, 'document.body.innerText.includes("Continue saved work")', 'Continue saved work offered', 60000);
  return { paused: true, runId: run.runId, step: run.step ?? null, requestsAtPause: fixtureRequestCounts(server) };
}

async function pausedDiscovery(projectId) {
  const dir = path.join(dataRoot, 'projects', projectId, 'recovery', 'runs');
  for (const entry of await readdir(dir).catch(() => [])) {
    if (!entry.endsWith('.json')) continue;
    try {
      const record = JSON.parse(await readFile(path.join(dir, entry), 'utf8'));
      if (record.kind === 'source.discover' && record.status === 'paused') return record;
    } catch {}
  }
  return null;
}

async function scenarioResume(cdp, project) {
  await openProject(cdp, project.name);
  await waitFor(cdp, 'document.body.innerText.includes("Continue saved work")', 'saved work after restart', 180000);
  await click(cdp, 'Continue saved work');
  await waitQuickScanCompleted(project.projectId);
  const { state: job } = await waitWorkflowSettled(cdp, dataRoot, project.projectId, { accept: ['review', 'failed', 'cancelled'] });
  if (job.status !== 'review') throw new Error('Continue saved work did not complete: ' + job.status + ' ' + (job.error?.message ?? ''));
  return { status: job.status, selected: job.total };
}

async function stopApp(child) {
  try {
    const cdp = await connectCdp();
    await Promise.race([cdp.evaluate('window.close()').catch(() => {}), sleep(2000)]);
    cdp.close();
  } catch {}
  await sleep(1500);
  try { process.kill(-child.pid, 'SIGTERM'); } catch {}
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 8000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
  });
}

async function main() {
  const evidence = { schema: 'qms-packaged-bounded-scan-e2e@1', startedAt: new Date().toISOString(), stages: {} };
  await rm(work, { recursive: true, force: true });
  await mkdir(dataHome, { recursive: true });
  const server = await startWordpressFixtureServer({
    data: createLargeFixtureData({ posts: 36_000, media: 250_000, categories: 2_053, tags: 50 }),
    delayMs: 900
  });
  let child = null;
  let cdp = null;
  const env = { ...process.env, ROOTFS: rootfs, APP_DIR: appDir, DATA_HOME: dataHome };
  const launch = () => spawn(rootfs === '/' ? 'bash' : 'unshare', rootfs === '/' ? [sessionScript] : ['-rmpf', 'bash', sessionScript], { detached: true, stdio: 'ignore', env });
  try {
    stage('fixture ready');
    const bounded = await seedProject(server, 'NASA bounded acceptance', 'nasaboundedscan');
    const paused = await seedProject(server, 'NASA pause acceptance', 'nasapausescan');
    stage('seeded projects', { bounded: bounded.projectId, paused: paused.projectId });
    evidence.stages.seed = { boundedProjectId: bounded.projectId, pausedProjectId: paused.projectId, fixtureUrl: server.url };
    await writeSessionScript();

    stage('launching packaged app');
    child = launch();
    cdp = await connectCdp();
    await waitFor(cdp, 'document.querySelector("[data-testid=app-shell]") !== null', 'app shell', 180000);
    server.requests.length = 0;
    evidence.stages.boundedScan = await scenarioBoundedScan(cdp, server, bounded);
    stage('bounded scan passed', { total: evidence.stages.boundedScan.counts.total });

    server.requests.length = 0;
    evidence.stages.pause = await scenarioPause(cdp, server, paused);
    stage('pause passed');
    const postsBefore = server.requests.filter((request) => request.path.endsWith('/wp-json/wp/v2/posts')).length;
    cdp.close();
    cdp = null;
    await stopApp(child);
    child = null;

    child = launch();
    cdp = await connectCdp();
    stage('cdp connected');
    await waitFor(cdp, 'document.querySelector("[data-testid=app-shell]") !== null', 'app shell after restart', 180000);
    const resumed = await scenarioResume(cdp, paused);
    const postsAfter = server.requests.filter((request) => request.path.endsWith('/wp-json/wp/v2/posts')).length;
    evidence.stages.resume = { ...resumed, postsBefore, postsAfter, refetched: postsAfter > postsBefore, requests: fixtureRequestCounts(server) };
    if (postsAfter > postsBefore) throw new Error('resume re-fetched a completed content page');

    const state = await cdp.evaluate('({ shell: !!document.querySelector("[data-testid=app-shell]"), error: document.querySelector("[data-testid=renderer-error-screen]") !== null })');
    if (!state.shell || state.error) throw new Error('renderer showed a recovery screen');
    evidence.status = 'pass';
  } catch (error) {
    evidence.status = 'fail';
    evidence.error = error instanceof Error ? error.message : String(error);
    evidence.stages.rendererExceptions = cdp?.exceptions ?? [];
    evidence.visible = await cdp?.evaluate('document.body ? document.body.innerText.slice(0, 3000) : null').catch(() => null);
  } finally {
    if (cdp) cdp.close();
    if (child) await stopApp(child).catch(() => {});
    await server.close().catch(() => {});
    try {
      evidence.appLog = (await readFile(rootfs === '/' ? path.join(work, 'app.log') : path.join(rootfs, 'tmp/app.log'), 'utf8')).split('\n').slice(-60);
    } catch (error) {
      evidence.appLog = ['unavailable: ' + error.message];
    }
    evidence.finishedAt = new Date().toISOString();
    await writeFile(outFile, JSON.stringify(evidence, null, 2) + '\n');
    stage('evidence written', { status: evidence.status });
  }
  console.log(JSON.stringify({ status: evidence.status, out: outFile, error: evidence.error ?? null, stages: Object.keys(evidence.stages) }, null, 2));
  if (evidence.status !== 'pass') process.exit(1);
}

await main();
