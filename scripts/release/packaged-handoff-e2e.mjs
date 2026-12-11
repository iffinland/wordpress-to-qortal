#!/usr/bin/env node
/**
 * Real packaged-Electron acceptance test for the handoff flow (BUG-002).
 *
 * Seeds a finished local project (scan, single-post plan, verified media) with
 * the real engine, then drives the *packaged* app through the UI over CDP:
 * open project -> Project tools -> Publication details -> Generate handoff
 * package -> Export ZIP.
 * Asserts the window never goes blank, validates the ZIP manifest and every
 * SHA-256, restarts the app and reopens the prepared handoff.
 *
 * The GUI runs in an isolated Debian rootfs with Xvfb (no host package or
 * display changes). CDP is bound to 127.0.0.1 only for the duration of the run.
 */
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { createEngine } from '../../lib/engine/index.js';
import { openProject, openProjectTool } from './guided-driver.mjs';
import { fixedDiskProbe } from '../../lib/engine/disk.js';
import { GIB } from '../../lib/engine/config.js';
import { startWordpressFixtureServer } from '../../test-support/wordpress/fixtureServer.js';
import { startMediaServer } from '../../test-support/media/server.js';
import { startQdnServer } from '../../test-support/phase5/qdnServer.js';
import { createReceipt } from '../../lib/engine/publication/receipts.js';
import { buildFolderMapFromZip, validateHandoffPackage } from '../../viewer/src/publisher/handoff.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function argument(name, fallback = null) {
  const entry = process.argv.find((value) => value.startsWith('--' + name + '='));
  return entry ? entry.slice(('--' + name + '=').length) : fallback;
}

const appDir = path.resolve(argument('app', path.join(REPO_ROOT, 'desktop/release/linux-unpacked')));
const rootfs = path.resolve(argument('rootfs', '/home/iffi/dev-workspace/tmp/qms-phase9-rootfs/trixie'));
const work = path.resolve(argument('work', '/tmp/qms-packaged-e2e'));
const dataHome = path.join(work, 'datahome');
const dataRoot = path.join(dataHome, 'qortal-migration-studio');
// Visible project files folder (Documents/Qortal Migration Studio for users).
const filesRoot = path.join(work, 'files');
const outFile = path.resolve(argument('out', path.join(work, 'packaged-handoff-e2e.json')));
const sessionScript = path.join(work, 'session.sh');
const CDP_PORT = Number(argument('port', '9333'));

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const stage = (label, extra) => process.stderr.write('[stage] ' + label + (extra ? ' ' + JSON.stringify(extra) : '') + '\n');

async function seedProject() {
  await rm(dataHome, { recursive: true, force: true });
  await mkdir(dataHome, { recursive: true });
  const media = await startMediaServer({});
  // Match the owner's real shape: 19 media resources totalling ~8.8 MiB in one
  // handoff (1 content + 8 index + 1 manifest + 19 media = 29 resources).
  const images = Array.from({ length: 19 }, (_, index) => {
    const bytes = 478000 + index * 1000;
    return { url: media.url + '/media/known/alpha.jpg?bytes=' + bytes + '&i=' + index, bytes };
  });
  const imageHtml = images.map((entry, index) => '<img src="' + entry.url + '" alt="Acceptance image ' + index + '">').join('');
  const data = {
    site: { name: 'Acceptance Fixture', description: 'Packaged app acceptance fixture', namespaces: ['wp/v2'] },
    posts: [
      {
        id: 101,
        slug: 'acceptance-post',
        title: 'Acceptance post',
        content: '<p>Packaged handoff acceptance body.</p>' + imageHtml,
        excerpt: '<p>Acceptance excerpt</p>',
        date: '2026-10-01T10:00:00',
        date_gmt: '2026-10-01T10:00:00',
        modified: '2026-10-02T10:00:00',
        modified_gmt: '2026-10-02T10:00:00',
        status: 'publish',
        author: 7,
        featured_media: 0,
        categories: [],
        tags: [],
        format: 'standard'
      }
    ],
    pages: [],
    categories: [],
    tags: [],
    media: []
  };
  const wp = await startWordpressFixtureServer({ data });
  const engine = createEngine({ dataRoot, diskProbe: fixedDiskProbe(10 * GIB) });
  let handle = null;
  try {
    const project = await engine.projects.create({
      name: PROJECT_NAME,
      source: { adapter: 'wordpress', baseUrl: wp.url },
      target: { qdnName: 'AcceptanceName', siteName: PROJECT_NAME },
      settings: {
        disk: { reserveBytes: 0, maxBytesPerRun: 0 },
        media: { allowLoopback: true, allowExternalMedia: true, maxRetries: 0, retryDelayMs: 0 },
        // The website settings the guided studio stores when a user checks the
        // selected content (GuidedStudio preview): the default Generic CMS APP.
        website: { cms: 'generic-cms', service: 'APP', theme: { colors: { accent: '#4da3ff' } }, tagline: '' }
      }
    });
    handle = await engine.projects.open(project.id);
    // The engine requires an explicit scan mode (BUG-003 fail-closed guard).
    const discovered = await handle.source.discover({ mode: 'full', perPage: 100 });
    if (discovered.status !== 'completed') throw new Error('fixture discovery failed');
    const planResult = await handle.planning.create({ batchSize: 1, estimateMedia: true, persist: true });
    if (planResult.status !== 'completed') throw new Error('fixture plan failed: ' + JSON.stringify(planResult.plan?.errors ?? planResult.error));
    const planId = planResult.planId;
    const download = await handle.media.download({ planId, concurrency: 2 });
    if (!['completed', 'partial'].includes(download.status)) throw new Error('fixture media download failed: ' + download.status);
    const plan = await handle.planning.get(planId);
    return {
      projectId: project.id,
      planId,
      selectedCount: plan.plan.stats.selected,
      mediaCount: plan.plan.mediaSummary.count,
      mediaDownloadStatus: download.status,
      payloadBytes: plan.plan.media.reduce((total, entry) => total + (entry.bytes || 0), 0),
      siteId: project.siteId
    };
  } finally {
    if (handle) await handle.close().catch(() => {});
    await engine.close().catch(() => {});
    await wp.close().catch(() => {});
    await media.close().catch(() => {});
  }
}

async function writeSessionScript() {
  // On a normal host (--rootfs=/), run Xvfb from PATH with the host's own X11
  // libraries, like the bounded-scan and guided suites.
  if (rootfs === '/') {
    const native = `#!/bin/bash
set -e
APP=${JSON.stringify(appDir)}
W=${JSON.stringify(work)}
mkdir -p "$W/home" "$W/datahome" "$W/config" "$W/run"
chmod 700 "$W/run"
rm -rf "$W/config"; mkdir -p "$W/config"
Xvfb :98 -screen 0 1366x900x24 -nolisten unix -nolisten local -listen tcp -ac >"$W/xvfb.log" 2>&1 &
for i in $(seq 1 80); do (exec 3<>/dev/tcp/127.0.0.1/6098) 2>/dev/null && { exec 3>&-; break; }; sleep 0.25; done
if ! (exec 3<>/dev/tcp/127.0.0.1/6098) 2>/dev/null; then echo XVFB_FAILED; cat "$W/xvfb.log"; exit 1; fi
export XDG_DATA_HOME="$W/datahome" XDG_CONFIG_HOME="$W/config" XDG_RUNTIME_DIR="$W/run" QMS_FILES_ROOT="$W/files"
export DISPLAY=127.0.0.1:98
exec env QMS_ISOLATED_TEST=1 "$APP/qortal-migration-studio" --qms-isolated-test --no-sandbox --disable-gpu --disable-dev-shm-usage --remote-debugging-port=${CDP_PORT} --remote-allow-origins=* >"$W/app.log" 2>&1
`;
    await writeFile(sessionScript, native, { mode: 0o755 });
    return;
  }
  const script = `#!/bin/bash
set -e
R=${JSON.stringify(rootfs)}
APP=${JSON.stringify(appDir)}
W=${JSON.stringify(work)}
mkdir -p "$W/home" "$W/datahome" "$W/config" "$W/run"
chmod 700 "$W/run"
rm -rf "$W/config"; mkdir -p "$W/config"
rm -f "$R/tmp/.X98-lock" "$R/tmp/.X11-unix/X98"
unshare --kill-child=TERM -rmpf bash -c '
  R="'"$R"'"
  mkdir -p "$R/tmp/.X11-unix" "$R/var/lib/xkb"
  mount -t tmpfs -o mode=755 tmpfs "$R/dev" 2>/dev/null || true
  exec /usr/sbin/chroot "$R" /usr/bin/Xvfb :98 -screen 0 1366x900x24 -nolisten unix -nolisten local -listen tcp -ac
' >"$W/xvfb.log" 2>&1 &
for i in $(seq 1 80); do (exec 3<>/dev/tcp/127.0.0.1/6098) 2>/dev/null && { exec 3>&-; break; }; sleep 0.25; done
if ! (exec 3<>/dev/tcp/127.0.0.1/6098) 2>/dev/null; then echo XVFB_FAILED; cat "$W/xvfb.log"; exit 1; fi
export XDG_DATA_HOME="$W/datahome" XDG_CONFIG_HOME="$W/config" XDG_RUNTIME_DIR="$W/run" QMS_FILES_ROOT="$W/files"
export DISPLAY=127.0.0.1:98
LIBS="$APP"
exec env QMS_ISOLATED_TEST=1 LD_LIBRARY_PATH="$LIBS:$APP" "$APP/qortal-migration-studio" --qms-isolated-test --no-sandbox --disable-gpu --disable-dev-shm-usage --remote-debugging-port=${CDP_PORT} --remote-allow-origins=* >"$W/app.log" 2>&1
`;
  await writeFile(sessionScript, script, { mode: 0o755 });
}class Cdp {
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
  close() {
    try { this.ws.close(); } catch {}
  }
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

async function waitFor(cdp, expression, label, timeoutMs = 90000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await cdp.evaluate(expression).catch(() => false);
    if (value) return value;
    await sleep(250);
  }
  throw new Error('timed out waiting for ' + label);
}

const clickButton = (label) => `(() => { const button = [...document.querySelectorAll('button')].find((entry) => entry.textContent.trim() === ${JSON.stringify(label)}); if (!button) return false; button.click(); return true; })()`;
const clickButtonStartsWith = (label) => `(() => { const button = [...document.querySelectorAll('button')].find((entry) => entry.textContent.trim().startsWith(${JSON.stringify(label)})); if (!button) return false; button.click(); return true; })()`;

async function newestZip(dir) {
  const found = [];
  const walk = async (current) => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(absolute);
      else if (entry.name.endsWith('.zip')) found.push(absolute);
    }
  };
  await walk(dir);
  const stats = await Promise.all(found.map(async (file) => ({ file, mtime: (await stat(file)).mtimeMs })));
  stats.sort((left, right) => right.mtime - left.mtime);
  return stats[0]?.file ?? null;
}

async function verifyZip(zipPath) {
  const buffer = await readFile(zipPath);
  const entries = unzipSync(new Uint8Array(buffer));
  const manifestEntry = entries['handoff.json'];
  if (!manifestEntry) throw new Error('handoff.json missing from ZIP root');
  const manifest = JSON.parse(Buffer.from(manifestEntry).toString('utf8'));
  if (!Array.isArray(manifest.resources) || manifest.resources.length === 0) throw new Error('manifest has no resources');
  let verified = 0;
  let payloadBytes = 0;
  for (const resource of manifest.resources) {
    const payload = entries[resource.relativePath];
    if (!payload) throw new Error('missing payload ' + resource.relativePath);
    const bytes = Buffer.from(payload);
    if (bytes.length !== resource.bytes) throw new Error('byte mismatch for ' + resource.relativePath);
    const expected = String(resource.sha256 ?? '').replace(/^sha256:/, '');
    if (sha256(bytes) !== expected) throw new Error('sha256 mismatch for ' + resource.relativePath);
    payloadBytes += bytes.length;
    verified += 1;
  }
  // Run the released Migration Publisher (0.8.0-alpha.2) validation code on the
  // exported ZIP. This proves field/schema compatibility without a live QDN
  // publish; the Publisher's own validator checks the manifest, hashes, bundle
  // metadata and resource ordering.
  const publisher = await validateHandoffPackage(await buildFolderMapFromZip(new File([buffer], 'handoff.zip')));
  return {
    publisherCompatible: true,
    publisherResources: publisher.manifest.resources.length,
    publisherSummaryResources: publisher.summary.resources ?? null,
    zipBytes: buffer.length,
    zipSha256: sha256(buffer),
    resources: manifest.resources.length,
    verified,
    payloadBytes,
    mediaResources: manifest.resources.filter((resource) => resource.kind === 'media').length,
    service: manifest.resources.find((resource) => resource.kind === 'site')?.service ?? null,
    target: manifest.target?.qdnName ?? null,
    handoffId: manifest.handoffId
  };
}

const PROJECT_NAME = 'AstuAeda acceptance';

async function openPublishing(cdp) {
  await waitFor(cdp, "document.querySelector('[data-testid=app-shell]') !== null", 'app shell', 120000);
  // The guided studio offers "Recover and continue" for a project whose last
  // session did not close cleanly; openProject takes that path like a user.
  await openProject(cdp, PROJECT_NAME, 120000);
  await openProjectTool(cdp, 'Publication details');
  await waitFor(cdp, "document.querySelector('[data-testid=publishing-view]') !== null", 'publishing view');
}
function assertNotBlank(state) {
  if (!state.shell || state.error) throw new Error('renderer showed a recovery screen or lost the app shell');
}

async function generateHandoff(cdp) {
  await waitFor(cdp, "document.body.innerText.includes('resources selected')", 'plan selection');
  await waitFor(cdp, "!![...document.querySelectorAll('button')].find((entry) => entry.textContent.trim() === 'Generate handoff package' && !entry.disabled)", 'generate button enabled');
  const clicked = await cdp.evaluate(clickButton('Generate handoff package'));
  if (!clicked) throw new Error('Generate handoff package button not clickable');
  // 29 rows including 19 media resources: the exact shape that blanked the
  // renderer when status was missing.
  await waitFor(cdp, "document.body.innerText.includes('Handoff ready') || document.body.innerText.includes('Portable handoff is ready') || document.body.innerText.includes('Handoff package created')", 'handoff ready', 240000);
  const state = await cdp.evaluate("({ text: document.body.innerText, shell: !!document.querySelector('[data-testid=app-shell]'), error: document.querySelector('[data-testid=renderer-error-screen]') !== null, rows: document.querySelectorAll('tbody tr').length })");
  assertNotBlank(state);
  return state;
}

async function exportPrepared(cdp) {
  await waitFor(cdp, "!![...document.querySelectorAll('button')].find((entry) => entry.textContent.trim() === 'Export Publisher package (.zip)' && !entry.disabled)", 'export button');
  await cdp.evaluate(clickButton('Export Publisher package (.zip)'));
  await waitFor(cdp, "document.body.innerText.includes('Publisher package exported')", 'export confirmation', 180000);
  const state = await cdp.evaluate("({ text: document.body.innerText, shell: !!document.querySelector('[data-testid=app-shell]'), error: document.querySelector('[data-testid=renderer-error-screen]') !== null })");
  assertNotBlank(state);
  return state;
}

/**
 * Recovery path for an existing handoff directory without a ZIP: select the
 * handoff and click "Package existing handoff (.zip)". This calls exportBundle
 * only; it must not call publication.prepare or duplicate resources.
 */
async function packageExisting(cdp) {
  await waitFor(cdp, "!!document.querySelector('[data-testid=package-existing-handoff]:not([disabled])')", 'package-existing button', 120000);
  const clicked = await cdp.evaluate("(() => { const button = document.querySelector('[data-testid=package-existing-handoff]'); if (!button || button.disabled) return false; button.click(); return true; })()");
  if (!clicked) throw new Error('package-existing button not clickable');
  await waitFor(cdp, "document.body.innerText.includes('Publisher package exported')", 'package-existing confirmation', 180000);
  const state = await cdp.evaluate("({ text: document.body.innerText, shell: !!document.querySelector('[data-testid=app-shell]'), error: document.querySelector('[data-testid=renderer-error-screen]') !== null })");
  assertNotBlank(state);
  return state;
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

async function handoffSnapshot(projectId) {
  const root = path.join(dataRoot, 'projects', projectId, 'publication', 'handoffs');
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  const dirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  if (dirs.length !== 1) throw new Error('expected exactly one handoff directory, found ' + dirs.length);
  const dir = path.join(root, dirs[0]);
  const manifest = JSON.parse(await readFile(path.join(dir, 'handoff.json'), 'utf8'));
  let verified = 0;
  let payloadBytes = 0;
  for (const resource of manifest.resources) {
    const bytes = await readFile(path.join(dir, resource.relativePath));
    const expected = String(resource.sha256 ?? '').replace(/^sha256:/, '');
    if (bytes.length !== resource.bytes) throw new Error('handoff byte mismatch: ' + resource.relativePath);
    if (sha256(bytes) !== expected) throw new Error('handoff hash mismatch: ' + resource.relativePath);
    payloadBytes += bytes.length;
    verified += 1;
  }
  const zips = [];
  const walk = async (current) => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(absolute);
      else if (entry.name.endsWith('.zip')) zips.push(absolute);
    }
  };
  await walk(dir);
  return {
    handoffDir: dir,
    handoffId: manifest.handoffId,
    schema: manifest.schema,
    resources: manifest.resources.length,
    resourcesByService: Object.fromEntries(Object.entries(manifest.resources.reduce((counts, resource) => {
      counts[resource.service] = (counts[resource.service] ?? 0) + 1;
      return counts;
    }, {})).sort(([left], [right]) => left.localeCompare(right))),
    genericCmsSite: manifest.resources.some((resource) => resource.kind === 'site' && resource.service === 'APP' && resource.name === manifest.target.qdnName),
    verified,
    payloadBytes,
    zipFilesInsideHandoffDir: zips.length,
    embeddedZipPaths: zips.map((file) => path.relative(dir, file).split(path.sep).join('/')).sort(),
    readmePresent: (await readdir(dir)).includes('README.txt')
  };
}

/**
 * H (second half): import a Publisher receipt through the packaged UI and prove
 * that only independent exact read-back promotes every resource. The receipt is
 * synthetic; the QDN node is the read-only fixture. No signing, no QDN write and
 * no wallet interaction occurs.
 */
async function importReceiptAndVerify(cdp, projectId, handoffDir, manifest) {
  const receipt = createReceipt({
    handoff: manifest,
    receiptId: 'rcp_pkgaccept0001',
    publisher: {
      accountAddress: 'QipPqwJeLtx89dXcSkY7vimMUNT8Gy5k2E',
      name: manifest.target.qdnName,
      appVersion: '0.8.0-rc.1'
    },
    results: manifest.resources.map((resource) => ({
      resourceId: resource.id,
      service: resource.service,
      name: resource.name,
      identifier: resource.identifier,
      status: 'submitted',
      reason: null,
      txSignature: 'simulated-' + resource.id,
      submittedAt: new Date().toISOString(),
      confirmedAt: null,
      verification: null
    })),
    createdAt: new Date().toISOString(),
    appVersion: '0.8.0-rc.1'
  });

  const qdn = await startQdnServer();
  try {
    for (const resource of manifest.resources) {
      const bytes = await readFile(path.join(handoffDir, resource.relativePath));
      qdn.set({
        service: resource.service,
        name: resource.name,
        identifier: resource.identifier,
        bytes,
        contentType: resource.contentType ?? 'application/octet-stream',
        status: 'READY'
      });
    }

    await waitFor(cdp, '!!document.querySelector(\'textarea[aria-label="Receipt JSON"]\')', 'receipt textarea', 60000);
    const filled = await cdp.evaluate(`(() => {
      const area = document.querySelector('textarea[aria-label="Receipt JSON"]');
      if (!area) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(area, ${JSON.stringify(JSON.stringify(receipt))});
      area.dispatchEvent(new Event('input', { bubbles: true }));
      area.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!filled) throw new Error('could not fill the receipt textarea');
    await waitFor(cdp, "!![...document.querySelectorAll('button')].find((entry) => entry.textContent.trim() === 'Import receipt' && !entry.disabled)", 'import receipt enabled', 30000);
    await cdp.evaluate(clickButton('Import receipt'));
    await waitFor(cdp, "document.body.innerText.includes('Receipt imported as Publisher-reported evidence')", 'receipt imported', 120000);
    const beforeVerify = await cdp.evaluate('document.body.innerText');
    if (/Exact read-back completed for every resource/.test(beforeVerify)) {
      throw new Error('receipt import alone claimed exact read-back');
    }

    const nodeSet = await cdp.evaluate(`(() => {
      const label = [...document.querySelectorAll('label')].find((node) => (node.innerText || '').includes('Qortal node for read-only verification'));
      const input = label ? label.querySelector('input') : null;
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(qdn.url)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!nodeSet) throw new Error('could not set the verification node URL');
    await waitFor(cdp, "!![...document.querySelectorAll('button')].find((entry) => entry.textContent.trim() === 'Run independent QDN verification' && !entry.disabled)", 'verify button', 30000);
    await cdp.evaluate(clickButton('Run independent QDN verification'));
    await waitFor(cdp, "document.body.innerText.includes('Exact read-back completed for every resource')", 'exact read-back', 240000);
    const summary = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const rows = [...document.querySelectorAll('tbody tr')];
      return {
        remoteVerifiedRows: rows.filter((row) => /remote verified/i.test(row.innerText)).length,
        totalRows: rows.length,
        text: text.slice(0, 1200)
      };
    })()`);
    if (summary.remoteVerifiedRows < manifest.resources.length) {
      throw new Error('only ' + summary.remoteVerifiedRows + ' of ' + manifest.resources.length + ' resources show remote verified');
    }
    return {
      receiptId: receipt.receiptId,
      resources: manifest.resources.length,
      nodeUrl: qdn.url,
      importClaimedVerification: false,
      remoteVerifiedRows: summary.remoteVerifiedRows,
      verifiedMessage: 'Exact read-back completed for every resource',
      uiText: summary.text
    };
  } finally {
    await qdn.close().catch(() => {});
  }
}
async function main() {
  const evidence = { schema: 'qms-packaged-handoff-e2e@1', startedAt: new Date().toISOString(), stages: {} };
  await mkdir(work, { recursive: true });
  evidence.stages.seed = await seedProject();
  stage('seed ready', { projectId: evidence.stages.seed.projectId });
  await writeSessionScript();

  const env = { ...process.env, ROOTFS: rootfs, APP_DIR: appDir, DATA_HOME: dataHome, CDP_PORT: String(CDP_PORT) };
  stage('launching app');
  let child = spawn('bash', [sessionScript], { detached: true, stdio: 'ignore', env });
  let cdp = null;
  try {
    cdp = await connectCdp();
    stage('cdp connected');
    await openPublishing(cdp);
    stage('publishing view open');
    evidence.stages.firstRun = await generateHandoff(cdp);
    evidence.stages.handoffDir = await handoffSnapshot(evidence.stages.seed.projectId);
    if (evidence.stages.handoffDir.resources !== 30 || evidence.stages.handoffDir.resourcesByService.IMAGE !== 19 || evidence.stages.handoffDir.resourcesByService.DOCUMENT !== 10 || evidence.stages.handoffDir.resourcesByService.APP !== 1 || !evidence.stages.handoffDir.genericCmsSite) {
      throw new Error('expected 19 IMAGE, 10 DOCUMENT and one Generic CMS APP resource, found ' + JSON.stringify(evidence.stages.handoffDir.resourcesByService));
    }
    if (evidence.stages.handoffDir.zipFilesInsideHandoffDir !== 1 || evidence.stages.handoffDir.embeddedZipPaths[0] !== 'payload/site/default.zip') {
      throw new Error('handoff must contain only the Generic CMS APP bundle at payload/site/default.zip, found ' + JSON.stringify(evidence.stages.handoffDir.embeddedZipPaths));
    }
    await exportPrepared(cdp);
    stage('zip exported');
    const firstZip = await newestZip(filesRoot);
    if (!firstZip) throw new Error('no exported ZIP found after export');
    evidence.stages.firstZip = { path: firstZip, ...(await verifyZip(firstZip)) };
    if (evidence.stages.firstZip.resources !== 30) throw new Error('exported ZIP does not contain 30 resources');
    if (evidence.stages.firstZip.payloadBytes < 8.5 * 1024 * 1024) throw new Error('exported payload bytes are implausibly small');

    // Simulate the owner's state: the handoff directory is complete but the
    // ZIP is gone. A restart must package it without regenerating anything.
    await rm(filesRoot, { recursive: true, force: true });
    evidence.stages.recovery = { zipRemoved: true, handoffDirKept: true };

    await stopApp(child);
    cdp.close();
    cdp = null;

    stage('restarting app');
    child = spawn('bash', [sessionScript], { detached: true, stdio: 'ignore', env });
    cdp = await connectCdp();
    stage('restart cdp connected');
    await openPublishing(cdp);
    evidence.stages.restart = await packageExisting(cdp);
    const recreated = await newestZip(filesRoot);
    if (!recreated) throw new Error('package-existing did not produce a ZIP');
    const after = await handoffSnapshot(evidence.stages.seed.projectId);
    evidence.stages.restartZip = {
      path: recreated,
      handoffDirsAfterRecovery: 1,
      handoffIdUnchanged: after.handoffId === evidence.stages.handoffDir.handoffId,
      ...(await verifyZip(recreated))
    };
    if (!evidence.stages.restartZip.handoffIdUnchanged) throw new Error('recovery changed the handoff identity');
    if (evidence.stages.restartZip.zipSha256 !== evidence.stages.firstZip.zipSha256) {
      throw new Error('recovery produced different ZIP bytes');
    }
    const handoffDir = path.join(dataRoot, 'projects', evidence.stages.seed.projectId, 'publication', 'handoffs', (await readdir(path.join(dataRoot, 'projects', evidence.stages.seed.projectId, 'publication', 'handoffs')))[0]);
    const manifest = JSON.parse(await readFile(path.join(handoffDir, 'handoff.json'), 'utf8'));
    evidence.stages.receiptVerify = await importReceiptAndVerify(cdp, evidence.stages.seed.projectId, handoffDir, manifest);
    stage('receipt and read-back verified');
    evidence.status = 'pass';
  } catch (error) {
    evidence.status = 'fail';
    evidence.error = error instanceof Error ? error.message : String(error);
    evidence.stages.rendererExceptions = cdp?.exceptions ?? [];
    evidence.visible = await cdp?.evaluate('document.body ? document.body.innerText.slice(0, 4000) : null').catch(() => null);
  } finally {
    if (cdp) cdp.close();
    if (child) await stopApp(child);
    await copyFile(path.join(work, 'app.log'), path.join(work, 'app-log-tail.log')).catch(() => {});
    await copyFile(path.join(work, 'xvfb.log'), path.join(work, 'xvfb-log-tail.log')).catch(() => {});
    evidence.finishedAt = new Date().toISOString();
    await writeFile(outFile, JSON.stringify(evidence, null, 2) + '\n');
  }
  console.log(JSON.stringify({ status: evidence.status, out: outFile, error: evidence.error ?? null, stages: Object.keys(evidence.stages) }, null, 2));
  if (evidence.status !== 'pass') process.exit(1);
}

await main();
