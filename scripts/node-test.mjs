/**
 * `node --test` with a default timeout, so a hung test fails and is named instead of holding a CI
 * job until its `timeout-minutes` cancels it with a log that names nothing.
 *
 *   node scripts/node-test.mjs [node options] [files]
 *
 * runs `node --test <the timeout> [node options] [files]`, with stdio, exit code and signals passed
 * through. Every place that starts `node --test` goes through this file (the package `test`
 * scripts, the workflow steps, `scripts/coverage.mjs` by `testTimeoutFlags`), so the policy is here
 * and nowhere else.
 *
 * `--test-timeout` does not mean the same on every Node:
 *
 * - Node 24 bounds each test. A test with its own `{ timeout }` keeps it. Measured on 24.16.0 to
 *   24.22.1; the slowest test without a timeout of its own takes about 22 seconds on a busy laptop,
 *   so the default is five times that.
 * - Node 22 (measured on 22.18.0) bounds each test file, whole: a file that runs longer than the
 *   value is cancelled however quick its tests are. The per-test value would cancel files that run
 *   for minutes, so there it is a file bound: ten minutes, 3.5 times the slowest file measured on
 *   22.18.0 (173 seconds, `widget-layout-types.test.ts`, four files at a time on a busy laptop)
 *   and under the 15 and 20 minute job limits, so a hung file is named before the job is cancelled.
 *
 * Other majors have not been measured and take the file bound, which cannot cancel a file that is
 * merely slow.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import url from 'node:url';

/** First Node major where `--test-timeout` is per test, rather than per test file. */
export const PER_TEST_FROM = 24;
export const TEST_TIMEOUT_MS = 120_000;
export const FILE_TIMEOUT_MS = 600_000;

/** The flag for the Node `version` (default: the running one). */
export function testTimeoutFlags(version = process.versions.node) {
  const major = Number(String(version).split('.')[0]);
  const ms = major >= PER_TEST_FROM ? TEST_TIMEOUT_MS : FILE_TIMEOUT_MS;
  // `NGN_NODE_TEST_TIMEOUT_MS` is for this file's own tests, which need a timeout of milliseconds.
  return [`--test-timeout=${process.env.NGN_NODE_TEST_TIMEOUT_MS ?? ms}`];
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === url.fileURLToPath(import.meta.url);

if (isMain) {
  const child = spawn(
    process.execPath,
    [...process.execArgv, '--test', ...testTimeoutFlags(), ...process.argv.slice(2)],
    { stdio: 'inherit' },
  );
  // A signal sent to this process (Ctrl-C reaches the whole group already; a CI cancel or a
  // `kill` reaches only this one) is the child's too.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.on(signal, () => child.kill(signal));
  child.on('error', (error) => {
    console.error(`node-test: ${error.message}`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    if (signal) {
      process.removeAllListeners(signal);
      process.kill(process.pid, signal);
    } else process.exit(code ?? 1);
  });
}
