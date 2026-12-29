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
 *
 * A per-test timeout is a timer in the test file's own process, so it cannot fire while a test
 * blocks that process (a `spawnSync` that never returns), and there is none once every test has ended
 * but something (a child process, a timer) keeps the process alive. So from Node 24 this process
 * holds each file to the file bound too: it stops a file that is over it, with whatever the file
 * started, and names both. The runner also waits for a file's output to close, which a process the
 * file left behind can hold open, so a run with no file left for as long is stopped as well, naming
 * the last that ended. `scripts/coverage.mjs` starts `node --test` itself, so it has only the
 * per-test timeout.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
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

/** Every process under `pid`, itself first, as `{ pid, command }`; none when it is not running. */
function processTree(pid) {
  const { status, stdout, error } = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,command='], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (status !== 0) throw new Error(`ps: ${error?.message ?? `exit code ${status}`}`);
  const all = stdout.split('\n').flatMap((line) => {
    const [, id, parent, command] = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line) ?? [];
    return id ? [{ pid: Number(id), parent: Number(parent), command }] : [];
  });
  const tree = all.filter((entry) => entry.pid === pid);
  for (const { pid: parent } of tree) tree.push(...all.filter((entry) => entry.parent === parent));
  return tree;
}

function killAll(processes) {
  for (const { pid } of processes) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Ended since it was listed.
    }
  }
}

/**
 * Stops each test file under `runner` that runs longer than the file bound, and the runner once it
 * has had no file running for as long. A test file's process lists itself in `dir` while it runs
 * (`node-test-running.mjs`).
 */
function holdFilesToBound(runner, dir) {
  const bound = Number(process.env.NGN_NODE_TEST_FILE_TIMEOUT_MS ?? FILE_TIMEOUT_MS);
  const after = `after ${bound / 1000} seconds`;
  const relative = (file) => path.relative(process.cwd(), file);
  let idleSince;
  let reported = false;
  const check = () => {
    const entries = readdirSync(dir).filter((name) => /^\d+$/.test(name));
    if (entries.length) idleSince = undefined;
    else idleSince ??= Date.now();
    if (idleSince !== undefined && Date.now() - idleSince >= bound) {
      const finished = path.join(dir, 'finished');
      const last = existsSync(finished) ? readFileSync(finished, 'utf8').trim().split('\n') : [];
      console.error(
        [
          `node-test: stopped the run, still going ${after} with no test file running.`,
          'A process one of them started may still hold its output. The last to end:',
          ...last.slice(-10).map((file) => `  ${relative(file)}`),
        ].join('\n'),
      );
      // The run failed, rather than being stopped from outside.
      process.exitCode = 1;
      killAll(processTree(runner.pid));
      return;
    }
    for (const name of entries) {
      const entry = path.join(dir, name);
      const started = statSync(entry, { throwIfNoEntry: false })?.mtimeMs;
      if (started === undefined || Date.now() - started < bound) continue;
      // One killed by a signal never took itself off the list, and its id may be another's now.
      const running = processTree(runner.pid).some(({ pid }) => pid === Number(name));
      const [test, ...under] = running ? processTree(Number(name)) : [];
      const file = test && readFileSync(entry, 'utf8');
      rmSync(entry, { force: true });
      if (!test) continue;
      console.error(
        [
          `node-test: stopped ${relative(file)}, still running ${after}.`,
          ...(under.length ? ['It was running:'] : []),
          ...under.map(({ command }) => `  ${command.slice(0, 300)}`),
        ].join('\n'),
      );
      killAll([test, ...under]);
    }
  };
  return setInterval(
    () => {
      try {
        check();
      } catch (error) {
        // A file can end between two reads of it, and the next check looks again.
        if (error.code === 'ENOENT') return;
        if (!reported) console.error(`node-test: cannot stop a test file: ${error.message}`);
        reported = true;
      }
    },
    Math.min(bound, 5_000),
  );
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === url.fileURLToPath(import.meta.url);

if (isMain) {
  // Node 22 holds a file to the bound itself, by `--test-timeout`.
  const holds = Number(process.versions.node.split('.')[0]) >= PER_TEST_FROM;
  const running = holds ? mkdtempSync(path.join(tmpdir(), 'node-test-running-')) : undefined;
  const child = spawn(
    process.execPath,
    [
      ...process.execArgv,
      ...(running ? ['--import', new URL('./node-test-running.mjs', import.meta.url).href] : []),
      '--test',
      ...testTimeoutFlags(),
      ...process.argv.slice(2),
    ],
    { stdio: 'inherit', env: { ...process.env, NGN_NODE_TEST_RUNNING: running } },
  );
  const watch = running && holdFilesToBound(child, running);
  // A signal sent to this process (Ctrl-C reaches the whole group already; a CI cancel or a
  // `kill` reaches only this one) is the child's too.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.on(signal, () => child.kill(signal));
  child.on('error', (error) => {
    if (running) rmSync(running, { recursive: true, force: true });
    console.error(`node-test: ${error.message}`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    clearInterval(watch);
    if (running) rmSync(running, { recursive: true, force: true });
    if (signal && !process.exitCode) {
      process.removeAllListeners(signal);
      process.kill(process.pid, signal);
    } else process.exit(code ?? 1);
  });
}
