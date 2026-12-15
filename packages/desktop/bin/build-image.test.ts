/**
 * native/scripts/build-image.sh, which CI builds its Linux images with, against a stand-in docker on
 * PATH: a shell script that hangs, fails or succeeds on each call.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../native/scripts/build-image.sh', import.meta.url));

/**
 * Runs the script with a docker whose body for the nth call is `calls[n - 1]`, and a per-attempt
 * limit of `seconds`. Answers the arguments each call got.
 */
function build(calls: string[], seconds = '1') {
  const dir = mkdtempSync(path.join(tmpdir(), 'ngn-build-image-'));
  try {
    const stub = path.join(dir, 'docker');
    const cases = calls.map((body, at) => `  ${at + 1}) ${body} ;;`).join('\n');
    writeFileSync(
      stub,
      `#!/usr/bin/env bash
n=$(( $(cat "${dir}/count" 2>/dev/null || echo 0) + 1 ))
echo "$n" > "${dir}/count"
echo "$*" >> "${dir}/args"
case "$n" in
${cases}
  *) exit 99 ;;
esac
`,
    );
    chmodSync(stub, 0o755);
    const began = Date.now();
    const result = spawnSync('bash', [script, '-t', 'ngn-el9', 'native/docker'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${dir}:${process.env['PATH']}`,
        NGN_IMAGE_ATTEMPT_SECONDS: seconds,
      },
      timeout: 30_000,
    });
    const args = existsSync(path.join(dir, 'args'))
      ? readFileSync(path.join(dir, 'args'), 'utf8').trim().split('\n')
      : [];
    return { ...result, ms: Date.now() - began, args };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('build-image.sh', () => {
  it('builds once when the first attempt succeeds, passing its arguments to docker build', () => {
    const result = build(['exit 0']);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.args, ['build -t ngn-el9 native/docker']);
  });

  it('stops an attempt that hangs and builds again, as a stalled package mirror needs', () => {
    const result = build(['exec sleep 30', 'exit 0']);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.args.length, 2);
    assert.ok(result.ms < 10_000, `took ${result.ms} ms: the hung attempt was not stopped`);
    assert.match(result.stdout + result.stderr, /attempt 1/);
  });

  it('builds again after an attempt that fails', () => {
    const result = build(['exit 1', 'exit 0']);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.args.length, 2);
  });

  it('fails when every attempt fails, after two', () => {
    const result = build(['exit 1', 'exec sleep 30']);
    assert.notEqual(result.status, 0);
    assert.equal(result.args.length, 2);
    assert.ok(result.ms < 10_000, `took ${result.ms} ms`);
  });
});
