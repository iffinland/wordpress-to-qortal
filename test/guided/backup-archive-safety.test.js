// Hostile backup archives must be refused before anything is written.
// The archives are built from raw ustar/PAX headers so that the tar library's
// own path sanitising on create cannot hide a traversal case.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdtemp, writeFile, readdir, rm, lstat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { restoreProjectBackup } from '../../lib/engine/backup.js';

function octal(value, length) {
  return value.toString(8).padStart(length - 1, '0') + '\0';
}

function header({ name, type = '0', size = 0, linkname = '' }) {
  const block = Buffer.alloc(512);
  block.write(name, 0, 100, 'utf8');
  block.write(octal(0o644, 8), 100, 'ascii');
  block.write(octal(0, 8), 108, 'ascii');
  block.write(octal(0, 8), 116, 'ascii');
  block.write(octal(size, 12), 124, 'ascii');
  block.write(octal(0, 12), 136, 'ascii');
  block.write(type, 156, 1, 'ascii');
  block.write(linkname, 157, 100, 'utf8');
  block.write('ustar\0' + '00', 257, 'ascii');
  block.fill(' ', 148, 156);
  let sum = 0;
  for (const byte of block) sum += byte;
  block.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
  return block;
}

function body(data) {
  const padded = Buffer.alloc(Math.ceil(data.length / 512) * 512);
  data.copy(padded);
  return padded;
}

function paxRecord(key, value) {
  const text = ' ' + key + '=' + value + '\n';
  let length = text.length;
  while (String(length).length + text.length !== length) length = String(length).length + text.length;
  return length + text;
}

// entries: { name, type?, data?, linkname?, pax? }
function archive(entries) {
  const parts = [];
  for (const entry of entries) {
    if (entry.pax) {
      const record = Buffer.from(Object.entries(entry.pax).map(([key, value]) => paxRecord(key, value)).join(''));
      parts.push(header({ name: 'PaxHeader', type: 'x', size: record.length }), body(record));
    }
    const data = Buffer.from(entry.data ?? '');
    parts.push(header({ name: entry.name, type: entry.type ?? '0', size: data.length, linkname: entry.linkname ?? '' }));
    if (data.length) parts.push(body(data));
  }
  parts.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(parts));
}

const VALID = [
  { name: 'qms-project-backup.json', data: '{}' },
  { name: 'project.json', data: '{}' }
];

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'qms-hostile-backup-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dataRoot = path.join(root, 'workspace');
  return { root, dataRoot };
}

async function assertRefused(t, entries, pattern) {
  const { root, dataRoot } = await fixture(t);
  const file = path.join(root, 'hostile.tar.gz');
  await writeFile(file, archive([...VALID, ...entries]));
  await assert.rejects(restoreProjectBackup(dataRoot, file), pattern);
  // Nothing escaped next to the archive, and no project or restore staging remains.
  assert.deepEqual((await readdir(root)).sort(), ['hostile.tar.gz']);
  await assert.rejects(lstat(path.join(os.tmpdir(), 'qms-escape-marker')), { code: 'ENOENT' });
}

test('restore refuses a parent-directory traversal path', async (t) => {
  await assertRefused(t, [{ name: '../escape.txt', data: 'x' }], /Unsafe backup path/);
});

test('restore refuses a nested traversal path', async (t) => {
  await assertRefused(t, [{ name: 'runs/../../escape.txt', data: 'x' }], /Unsafe backup path/);
});

test('restore refuses an absolute path', async (t) => {
  await assertRefused(t, [{ name: '/tmp/qms-escape-marker', data: 'x' }], /Unsafe backup path/);
});

test('restore refuses a backslash separator path', async (t) => {
  await assertRefused(t, [{ name: 'runs\\..\\..\\escape.txt', data: 'x' }], /Unsafe backup path/);
});

test('restore refuses a path ending in a dot segment', async (t) => {
  await assertRefused(t, [{ name: 'runs/.', type: '5' }], /Unsafe backup path/);
});

test('restore refuses a control character in a path', async (t) => {
  await assertRefused(t, [{ name: 'runs/a\nb.json', data: 'x' }], /Unsafe backup path/);
});

test('restore refuses a symbolic link that points outside', async (t) => {
  await assertRefused(t, [{ name: 'escape', type: '2', linkname: '/tmp' }], /links or special files/);
});

test('restore refuses a relative symbolic link chain', async (t) => {
  await assertRefused(t, [
    { name: 'a', type: '2', linkname: '..' },
    { name: 'b', type: '2', linkname: 'a/..' },
    { name: 'b/escape.txt', data: 'x' }
  ], /links or special files/);
});

test('restore refuses a hard link', async (t) => {
  await assertRefused(t, [{ name: 'hard', type: '1', linkname: '../outside' }], /links or special files/);
});

test('restore refuses a FIFO or device entry', async (t) => {
  await assertRefused(t, [{ name: 'pipe', type: '6' }], /links or special files/);
});

test('restore refuses a PAX path that overrides a safe ustar name', async (t) => {
  await assertRefused(t, [{ name: 'safe.txt', data: 'x', pax: { path: '../escape.txt' } }], /Unsafe backup path/);
});

test('restore refuses a PAX linkpath on a link entry', async (t) => {
  await assertRefused(t, [{ name: 'link', type: '2', linkname: 'safe', pax: { linkpath: '/etc' } }], /links or special files/);
});

test('restore refuses duplicate paths', async (t) => {
  await assertRefused(t, [{ name: 'project.json', data: '{"id":"x"}' }], /duplicate paths/);
});

test('restore refuses an archive without a project manifest', async (t) => {
  const { root, dataRoot } = await fixture(t);
  const file = path.join(root, 'hostile.tar.gz');
  await writeFile(file, archive([{ name: 'project.json', data: '{}' }]));
  await assert.rejects(restoreProjectBackup(dataRoot, file), /not a QMS project backup/);
});
