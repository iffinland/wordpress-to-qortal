import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { defaultDataRoot } from '../../lib/engine/storage/paths.js';

test('on macOS internal data is in Application Support, like in the desktop app', () => {
  assert.equal(defaultDataRoot({}, 'darwin'), path.posix.join(os.homedir(), 'Library/Application Support/qortal-migration-studio'));
  assert.equal(defaultDataRoot({ QMS_DATA_ROOT: '/data/qms' }, 'darwin'), path.resolve('/data/qms'));
});
