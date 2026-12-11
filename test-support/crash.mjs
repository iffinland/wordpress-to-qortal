import { writeSync } from 'node:fs';

/**
 * Crash helpers for tests that kill a child process at a checkpoint.
 *
 * On Linux a self-SIGKILL ends the child with signal SIGKILL. Windows has no
 * signals: the same call ends the process with exit code 1, which looks like
 * an ordinary failure. The child therefore writes a marker to stderr just
 * before it kills itself, and the parent accepts that marker on Windows.
 */
export const CRASH_MARKER = 'QMS_TEST_CRASH_KILL';

export function killSelf() {
  writeSync(2, CRASH_MARKER + '\n');
  process.kill(process.pid, 'SIGKILL');
}

/** True when an execFile error is the planned checkpoint kill. */
export function wasKilledAtCheckpoint(error) {
  if (error?.signal === 'SIGKILL' || error?.code === null) return true;
  return process.platform === 'win32' && String(error?.stderr ?? '').includes(CRASH_MARKER);
}
