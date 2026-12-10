#!/usr/bin/env node
// Stage both Q-App ZIPs for a bundle release.
//
// An unchanged component is reused byte-for-byte from the published GitHub
// release that already ships that exact versioned asset. It is accepted only
// when the release's SHA256SUMS, its release manifest, the GitHub asset digest
// and (where recorded) the runtime-accepted SHA-256 all agree with the bytes
// downloaded again here.
//
// A component whose version changed is never reused: it is built from the
// committed source, and must rebuild byte-identically before it is staged.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { REPO_ROOT, readJson } from './lib.mjs';
import { componentVersion, releaseArtifactPaths } from './artifact-set.mjs';
import { parseChecksums } from './component-release.mjs';

const REPO = process.env.QMS_REPO || 'iffinland/wordpress-to-qortal';
const API = 'https://api.github.com/repos/' + REPO;
const BUILD = {
  publisher: [['publisher:build'], ['publisher:validate'], ['publisher:package']],
  cms: [['cms-template:package']]
};

const release = await readJson(path.join(REPO_ROOT, 'qms-release.json'));
const paths = releaseArtifactPaths(REPO_ROOT, release);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function headers(accept = 'application/vnd.github+json') {
  const value = { 'user-agent': 'qms-reuse-qapps', accept };
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (token) value.authorization = 'Bearer ' + token;
  return value;
}

async function getJson(url) {
  const response = await fetch(url, { headers: headers() });
  if (!response.ok) throw new Error(url + ': HTTP ' + response.status);
  return response.json();
}

async function download(tag, name) {
  const url = 'https://github.com/' + REPO + '/releases/download/' + tag + '/' + name;
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(url + ': HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}

function manifestEntry(manifest, kind, name) {
  if (manifest?.schema === 'qms-component-release@1') {
    return manifest.component === kind && manifest.artifact?.name === name ? manifest.artifact : null;
  }
  if (manifest?.schema === 'qms-release-artifacts@1') {
    return (manifest.artifacts ?? []).find((item) => item.kind === kind && item.name === name) ?? null;
  }
  return null;
}

async function reuse(kind, releases) {
  const name = path.basename(paths[kind]);
  const holders = releases.filter((item) => !item.draft && item.assets?.some((asset) => asset.name === name));
  if (holders.length === 0) throw new Error('No published release ships ' + name + '; bump the ' + kind + ' version and build it instead.');
  const errors = [];
  for (const holder of holders) {
    try {
      const asset = holder.assets.find((item) => item.name === name);
      if (asset.state !== 'uploaded') throw new Error('asset is not uploaded');
      const manifestName = ['release-manifest.json', kind + '-release-manifest.json'].find((file) => holder.assets.some((item) => item.name === file));
      if (!manifestName) throw new Error('release has no artifact manifest');
      const manifest = JSON.parse((await download(holder.tag_name, manifestName)).toString('utf8'));
      const entry = manifestEntry(manifest, kind, name);
      if (!entry) throw new Error(manifestName + ' does not list ' + name);
      const sums = parseChecksums((await download(holder.tag_name, 'SHA256SUMS')).toString('utf8'));
      if (sums.get(name) !== entry.sha256) throw new Error('SHA256SUMS and ' + manifestName + ' disagree');
      if (asset.digest && asset.digest !== 'sha256:' + entry.sha256) throw new Error('GitHub asset digest disagrees with the manifest');
      const bytes = await download(holder.tag_name, name);
      if (sha256(bytes) !== entry.sha256 || bytes.length !== entry.bytes) throw new Error('downloaded bytes do not match the manifest');
      const accepted = release.componentReleases?.[kind]?.runtimeAcceptance?.sha256;
      if (accepted && accepted !== entry.sha256) throw new Error('bytes are not the runtime-accepted artifact');
      await mkdir(path.dirname(paths[kind]), { recursive: true });
      await writeFile(paths[kind], bytes);
      return { kind, name, mode: 'reused', sha256: entry.sha256, bytes: bytes.length, reusedFrom: holder.tag_name, manifest: manifestName };
    } catch (error) {
      errors.push(holder.tag_name + ': ' + error.message);
    }
  }
  throw new Error('Cannot reuse ' + name + ' from any release: ' + errors.join('; '));
}

function npm(script) {
  const result = spawnSync('npm', ['run', ...script], { cwd: REPO_ROOT, stdio: 'inherit' });
  if (result.status !== 0) throw new Error('npm run ' + script.join(' ') + ' failed');
}

async function buildFromSource(kind) {
  for (const step of BUILD[kind]) npm(step);
  return readFile(paths[kind]);
}

async function build(kind) {
  const name = path.basename(paths[kind]);
  const first = await buildFromSource(kind);
  const second = await buildFromSource(kind);
  if (!first.equals(second)) throw new Error('reproducibility failure: ' + name + ' changed between identical builds');
  return { kind, name, mode: 'built', sha256: sha256(second), bytes: second.length, reproducible: true };
}

// The committed source must still produce the published bytes; otherwise the
// component changed without a version bump and must not be reused.
async function reuseUnchanged(kind, releases) {
  const name = path.basename(paths[kind]);
  const rebuilt = sha256(await buildFromSource(kind));
  const entry = await reuse(kind, releases);
  if (rebuilt !== entry.sha256) {
    throw new Error(name + ' rebuilt from this source as ' + rebuilt + ', not the published ' + entry.sha256 + '; bump the ' + kind + ' version.');
  }
  return { ...entry, rebuiltSha256: rebuilt, sourceMatchesPublished: true };
}

const releases = [];
for (let page = 1; page <= 10; page += 1) {
  const batch = await getJson(API + '/releases?per_page=100&page=' + page);
  releases.push(...batch);
  if (batch.length < 100) break;
}
releases.sort((a, b) => Date.parse(b.published_at || b.created_at) - Date.parse(a.published_at || a.created_at));

const evidence = [];
for (const kind of ['publisher', 'cms']) {
  const name = path.basename(paths[kind]);
  const published = releases.some((item) => !item.draft && item.assets?.some((asset) => asset.name === name));
  // A published name is immutable: its bytes must be reused, never rebuilt.
  evidence.push(published ? await reuseUnchanged(kind, releases) : await build(kind));
}
evidence.forEach((entry) => { entry.componentVersion = componentVersion(release, entry.kind); });
await mkdir(path.join(REPO_ROOT, 'release'), { recursive: true });
await writeFile(path.join(REPO_ROOT, 'release/reused-qapps.json'), JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence, null, 2));
