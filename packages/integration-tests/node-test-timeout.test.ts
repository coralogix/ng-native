import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const wrapper = path.join(root, 'scripts/node-test.mjs');
const major = Number(process.versions.node.split('.')[0]);
const { testTimeoutFlags, PER_TEST_FROM, TEST_TIMEOUT_MS, FILE_TIMEOUT_MS } = (await import(
  pathToFileURL(wrapper).href
)) as {
  testTimeoutFlags: (version?: string) => string[];
  PER_TEST_FROM: number;
  TEST_TIMEOUT_MS: number;
  FILE_TIMEOUT_MS: number;
};

// Every line that starts `node --test` or the wrapper: the package scripts and the workflow steps.
// The coverage script builds its own arguments, and `coverage-script.test.ts` checks those.
function manifests() {
  const files = ['package.json'];
  for (const group of ['packages', 'examples', 'apps']) {
    if (!existsSync(path.join(root, group))) continue;
    for (const dir of readdirSync(path.join(root, group))) {
      const file = path.join(group, dir, 'package.json');
      if (existsSync(path.join(root, file))) files.push(file);
    }
  }
  for (const file of readdirSync(path.join(root, '.github/workflows')))
    if (/\.ya?ml$/.test(file)) files.push(path.join('.github/workflows', file));
  return files.flatMap((file) =>
    readFileSync(path.join(root, file), 'utf8')
      .split('\n')
      .map((line) => ({ file, line: line.trim() })),
  );
}

// Runs the wrapper (or plain `node --test`) on one fixture file in a directory of its own.
function inFixture<T>(source: string, check: (dir: string) => T): T {
  const dir = mkdtempSync(path.join(tmpdir(), 'node-test-wrapper-'));
  try {
    writeFileSync(path.join(dir, 'fixture.test.mjs'), source);
    return check(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Set by the `node --test` running this file: left in, a child run skips its own tests.
const env = (extra: Record<string, string> = {}) => ({
  ...process.env,
  NODE_TEST_CONTEXT: undefined,
  ...extra,
});

// A referenced interval keeps the event loop alive, as a child process that never exits would. An
// unref'd one makes Node 22 fail the test at once with another error, because the loop empties.
const hang = `import { it } from 'node:test';
it('never settles', async () => {
  setInterval(() => {}, 1000);
  await new Promise(() => {});
});
it('takes longer than the default but sets its own', { timeout: 10_000 }, async () => {
  await new Promise((resolve) => setTimeout(resolve, 800));
});
`;

describe('the default node --test timeout', () => {
  it('goes through the wrapper in every place CI starts node --test', () => {
    const lines = manifests();
    const raw = lines.filter(
      // `node ... --test`, not prose such as "the `node --test` hook".
      ({ line }) => /\bnode\b[^|&]*\s--test(?![-\w`])/.test(line),
    );
    assert.deepEqual(
      raw.map(({ file, line }) => `${file}: ${line}`),
      [],
      'runs node --test, not scripts/node-test.mjs',
    );
    const literal = lines.filter(({ line }) => line.includes('--test-timeout'));
    assert.deepEqual(
      literal.map(({ file, line }) => `${file}: ${line}`),
      [],
      'sets a timeout of its own, which is the wrapper’s to choose',
    );
    const wrapped = lines.filter(({ line }) =>
      /\bnode (\S+\/)?scripts\/node-test\.mjs\b/.test(line),
    );
    assert.ok(wrapped.length >= 10, `found only ${wrapped.length} runs through the wrapper`);
  });

  it('is per test from Node 24, where --test-timeout is, and a bound on the file before', () => {
    assert.equal(PER_TEST_FROM, 24);
    assert.deepEqual(testTimeoutFlags('24.0.0'), [`--test-timeout=${TEST_TIMEOUT_MS}`]);
    assert.deepEqual(testTimeoutFlags('26.1.0'), [`--test-timeout=${TEST_TIMEOUT_MS}`]);
    assert.deepEqual(testTimeoutFlags('22.18.0'), [`--test-timeout=${FILE_TIMEOUT_MS}`]);
    assert.deepEqual(testTimeoutFlags('23.11.0'), [`--test-timeout=${FILE_TIMEOUT_MS}`]);
    assert.ok(FILE_TIMEOUT_MS > TEST_TIMEOUT_MS);
  });

  it('fails a hung test by name through the wrapper, and a test with its own timeout keeps it', () =>
    inFixture(hang, (dir) => {
      const started = Date.now();
      const result = spawnSync(
        process.execPath,
        [wrapper, '--test-force-exit', '--test-reporter=spec', 'fixture.test.mjs'],
        {
          cwd: dir,
          encoding: 'utf8',
          timeout: 30_000,
          killSignal: 'SIGKILL',
          env: env({ NGN_NODE_TEST_TIMEOUT_MS: '300' }),
        },
      );
      const output = result.stdout + result.stderr;
      assert.equal(result.status, 1, output);
      assert.ok(Date.now() - started < 15_000, 'did not stop at the timeout');
      assert.match(output, /timed out after 300ms/, output);
      // Node 24 bounds the test and names it. Node 22 bounds the file, and names that.
      if (major >= PER_TEST_FROM) {
        assert.match(output, /✖ never settles/, output);
        assert.match(output, /✔ takes longer than the default but sets its own/, output);
      } else assert.match(output, /fixture\.test\.mjs/, output);
    }));

  // Node 22 bounds the file itself, by `--test-timeout`.
  describe('a test file that never ends', { skip: major < PER_TEST_FROM }, () => {
    const alive = (pid: number) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    const run = (dir: string, extra: Record<string, string> = {}, args = ['fixture.test.mjs']) =>
      spawnSync(process.execPath, [wrapper, '--test-reporter=spec', ...args], {
        cwd: dir,
        encoding: 'utf8',
        timeout: 45_000,
        killSignal: 'SIGKILL',
        env: env({ NGN_NODE_TEST_FILE_TIMEOUT_MS: '2000', ...extra }),
      });
    const stopped = (source: string, check?: (dir: string) => void) =>
      inFixture(source, (dir) => {
        const result = run(dir);
        const output = result.stdout + result.stderr;
        assert.equal(result.status, 1, output);
        assert.match(output, /stopped fixture\.test\.mjs, still running after 2 seconds/, output);
        check?.(dir);
        return output;
      });

    it('is stopped and named where a test blocks the process, with what it was waiting for', async () => {
      let pid = 0;
      const output = stopped(
        `import { it } from 'node:test';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
it('blocks', () => {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)']);
  writeFileSync('child', String(child.pid));
  // As spawnSync does, for a child that never ends.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
});
`,
        (dir) => (pid = Number(readFileSync(path.join(dir, 'child'), 'utf8'))),
      );
      assert.match(output, /It was running:\n.*setTimeout\(\(\) => \{\}, 60_000\)/, output);
      // Killed, it is still listed until the system has cleared it away.
      for (let waited = 0; alive(pid); waited += 50) {
        assert.ok(waited < 10_000, 'what the test started is still running');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    });

    it('is stopped and named where every test ended, after a worker of its own did', () => {
      const output = stopped(`import { it } from 'node:test';
import { writeFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
it('leaves a timer', async () => {
  writeFileSync('worker.mjs', '');
  await new Promise((resolve) => new Worker('./worker.mjs').on('exit', resolve));
  setInterval(() => {}, 1000);
});
`);
      assert.match(output, /✔ leaves a timer/, output);
    });

    // A file that ends at once and leaves a process holding its output, started with `options`.
    const leaving = (options: string) => `import { it } from 'node:test';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
it('leaves a process', () => {
  const left = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], {
    detached: true,
    stdio: 'inherit',
    ${options}
  });
  writeFileSync('left', String(left.pid));
  left.unref();
});
`;
    const leftIn = (dir: string) => Number(readFileSync(path.join(dir, 'left'), 'utf8'));
    const idle = { NGN_NODE_TEST_FILE_TIMEOUT_MS: '600000', NGN_NODE_TEST_IDLE_TIMEOUT_MS: '2000' };

    it('has what it left behind stopped and named, however many files ended after it', async () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'node-test wrapper-'));
      try {
        writeFileSync(path.join(dir, 'a.test.mjs'), leaving(''));
        for (let i = 0; i < 11; i++)
          writeFileSync(
            path.join(dir, `quick${i}.test.mjs`),
            `import { it } from 'node:test'; it('quick', () => {});`,
          );
        const result = run(dir, idle, ['--test-concurrency=2', '*.test.mjs']);
        const output = result.stdout + result.stderr;
        assert.equal(result.status, 1, output);
        assert.match(
          output,
          /^ {2}a\.test\.mjs left .*setTimeout\(\(\) => \{\}, 60_000\)$/m,
          output,
        );
        assert.doesNotMatch(output, /quick\d+\.test\.mjs left/, output);
        assert.doesNotMatch(result.stderr, /NGN_NODE_TEST/, 'an environment was printed');
        // The runner got to its summary.
        assert.match(output, /ℹ pass 12/, output);
        for (let waited = 0; alive(leftIn(dir)); waited += 50) {
          assert.ok(waited < 10_000, 'what the test left is still running');
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it('ends the run, naming the last files, where what it left cannot be found', () =>
      inFixture(leaving('env: {},'), (dir) => {
        try {
          const result = run(dir, idle);
          const output = result.stdout + result.stderr;
          assert.equal(result.status, 1, output);
          assert.match(output, /stopped the run, .*\n.*\n  fixture\.test\.mjs/, output);
        } finally {
          process.kill(leftIn(dir), 'SIGKILL');
        }
      }));

    it('leaves alone another process that has the id of one that was killed', async () => {
      const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)']);
      try {
        // The fixture lists the other process as a test file started long ago, and ends once the
        // wrapper has looked at it.
        inFixture(
          `import { it } from 'node:test';
import { existsSync, utimesSync, writeFileSync } from 'node:fs';
it('waits', async () => {
  const entry = process.env.NGN_NODE_TEST_RUNNING + '/${other.pid}';
  writeFileSync(entry, 'other.test.mjs');
  utimesSync(entry, 0, 0);
  while (existsSync(entry)) await new Promise((resolve) => setTimeout(resolve, 20));
});
`,
          (dir) => {
            const result = run(dir);
            assert.equal(result.status, 0, result.stdout + result.stderr);
          },
        );
        // Its end, had it been killed, is only seen once this process is back in its event loop.
        await new Promise((resolve) => setTimeout(resolve, 500));
        assert.equal(other.exitCode ?? other.signalCode, null);
      } finally {
        other.kill('SIGKILL');
      }
    });

    it('is reported where the processes cannot be listed', () =>
      inFixture(
        `import { it } from 'node:test';
it('waits', () => new Promise((resolve) => setTimeout(resolve, 5000)));
`,
        (dir) => {
          const result = run(dir, { PATH: dir });
          assert.match(result.stderr, /cannot stop a test file: ps: /);
        },
      ));
  });

  it('passes the exit code, the output and the node options through', () =>
    inFixture(
      `import { it } from 'node:test';
it('passes', () => { console.log('marker-' + process.env.WRAPPED); });
it('fails', () => { throw new Error('boom-marker'); });
`,
      (dir) => {
        const run = (...args: string[]) =>
          spawnSync(process.execPath, [wrapper, ...args, 'fixture.test.mjs'], {
            cwd: dir,
            encoding: 'utf8',
            env: env({ WRAPPED: 'yes' }),
          });
        const failing = run('--test-reporter=spec');
        assert.equal(failing.status, 1);
        assert.match(failing.stdout, /marker-yes/);
        assert.match(failing.stdout + failing.stderr, /boom-marker/);
        // An option for node, and one for the test runner, both reach it.
        const only = run('--test-name-pattern=^passes$', '--no-warnings');
        assert.equal(only.status, 0, only.stdout + only.stderr);
      },
    ));

  it('passes a signal on to the run, which ends with it', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'node-test-wrapper-'));
    try {
      const ready = path.join(dir, 'ready');
      writeFileSync(
        path.join(dir, 'fixture.test.mjs'),
        `import { it } from 'node:test';
import { writeFileSync } from 'node:fs';
it('waits', async () => {
  writeFileSync(${JSON.stringify(ready)}, String(process.pid));
  setInterval(() => {}, 1000);
  await new Promise(() => {});
});
`,
      );
      const child = spawn(process.execPath, [wrapper, 'fixture.test.mjs'], {
        cwd: dir,
        stdio: 'ignore',
        env: env(),
      });
      let pid = 0;
      const ended = new Promise<[number | null, string | null]>((resolve) =>
        child.on('exit', (code, signal) => resolve([code, signal])),
      );
      try {
        for (let waited = 0; !existsSync(ready); waited += 50) {
          assert.ok(waited < 20_000, 'the fixture never started');
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        pid = Number(readFileSync(ready, 'utf8'));
        child.kill('SIGTERM');
        // The run's own end: Node's runner answers SIGTERM with an exit code, not the signal.
        const [code, signal] = await ended;
        assert.ok(signal === 'SIGTERM' || (code ?? 0) !== 0, `ended with ${code} ${signal}`);
        // The test file's process went with it, rather than being left running.
        const alive = () => {
          try {
            process.kill(pid, 0);
            return true;
          } catch {
            return false;
          }
        };
        for (let waited = 0; alive(); waited += 50) {
          assert.ok(waited < 10_000, 'the test file is still running');
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      } finally {
        child.kill('SIGKILL');
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          // Already gone, which is what the signal should have done.
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
