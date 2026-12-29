/**
 * Loaded by `scripts/node-test.mjs` into each test file's process: lists the process, by its id and
 * its file, in a directory for as long as it runs, so that script can stop one that never ends, and
 * adds its file to `finished` there as it ends. It also names its file in the environment, which
 * every process it starts inherits, so one it leaves behind can be traced back to it.
 */
import { appendFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isMainThread } from 'node:worker_threads';

const dir = process.env.NGN_NODE_TEST_RUNNING;
// The runner loads this too, and has no file of its own. So does each worker a test starts, whose
// `exit` is not the process's.
if (dir && isMainThread && process.env.NODE_TEST_CONTEXT && process.argv[1]) {
  const entry = path.join(dir, String(process.pid));
  writeFileSync(entry, process.argv[1]);
  // Encoded, so that it has no space in it: `ps` puts one between variables.
  process.env.NGN_NODE_TEST_FILE = encodeURIComponent(process.argv[1]);
  process.on('exit', () => {
    rmSync(entry, { force: true });
    appendFileSync(path.join(dir, 'finished'), `${process.argv[1]}\n`);
  });
}
