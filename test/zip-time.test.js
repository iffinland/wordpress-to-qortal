import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Both ways QMS writes a ZIP: the website bundle and the publication package.
const script = `
  import { createHash } from 'node:crypto';
  import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
  import os from 'node:os';
  import path from 'node:path';
  import { zipBundle } from './lib/engine/publication/bundle.js';
  import { writeZipFile } from './lib/engine/publication/zip-file.js';
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const work = await mkdtemp(path.join(os.tmpdir(), 'qms-zip-time-'));
  await writeFile(path.join(work, 'handoff.json'), '{}');
  const target = path.join(os.tmpdir(), path.basename(work) + '.zip');
  await writeZipFile(work, target);
  console.log(hash(zipBundle([{ path: 'index.html', bytes: Buffer.from('ok') }])) + ' ' + hash(await readFile(target)));
  await rm(work, { recursive: true }); await rm(target);
`;

test('packages can be made in every timezone, with identical bytes', () => {
  const run = (TZ) => execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root, env: { ...process.env, TZ }, encoding: 'utf8' });
  const expected = run('UTC');
  for (const TZ of ['America/New_York', 'America/Los_Angeles', 'America/Sao_Paulo', 'Pacific/Honolulu', 'Europe/Tallinn', 'Asia/Tokyo', 'Pacific/Kiritimati']) {
    assert.equal(run(TZ), expected, TZ);
  }
});
