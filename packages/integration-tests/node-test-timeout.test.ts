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
