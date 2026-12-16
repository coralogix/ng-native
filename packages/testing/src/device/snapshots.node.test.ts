/** Snapshots in a device test: Vitest's snapshot files read and written through the pool. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DeviceSnapshotEnvironment, inferInlineSnapshotFrames } from './snapshots.ts';

/** An environment over a pool that records each call and answers from `answers`. */
function environment(answers: Record<string, unknown> = {}) {
  const calls: unknown[][] = [];
  const rpc = async (method: string, ...args: unknown[]) => {
    calls.push(['rpc', method, ...args]);
    return answers[method];
  };
  const files = async (op: string, path: string, content?: string) => {
    calls.push(['files', op, path, ...(content === undefined ? [] : [content])]);
    return answers[op];
  };
  return { snapshots: new DeviceSnapshotEnvironment(rpc, files), calls };
}

describe('the device snapshot environment', () => {
  it("asks the pool where a test's snapshot file is", async () => {
    const { snapshots, calls } = environment({
      resolveSnapshotPath: '/app/__snapshots__/card.test.ts.snap',
    });
    assert.equal(
      await snapshots.resolvePath('/app/card.test.ts'),
      '/app/__snapshots__/card.test.ts.snap',
    );
    assert.deepEqual(calls, [['rpc', 'resolveSnapshotPath', '/app/card.test.ts']]);
  });

  it("puts a file snapshot's relative path beside its test, and leaves an absolute one", async () => {
    const { snapshots } = environment();
    assert.equal(
      await snapshots.resolveRawPath('/app/src/card.test.ts', 'card.txt'),
      '/app/src/card.txt',
    );
    assert.equal(
      await snapshots.resolveRawPath('/app/src/card.test.ts', '/elsewhere/card.txt'),
      '/elsewhere/card.txt',
    );
  });

  it('reads, writes and removes snapshot files through the pool, which has the disk', async () => {
    const { snapshots, calls } = environment({ read: 'exports[`card 1`] = `"x"`;' });
    assert.equal(await snapshots.readSnapshotFile('/a.snap'), 'exports[`card 1`] = `"x"`;');
    await snapshots.saveSnapshotFile('/a.snap', 'new');
    await snapshots.removeSnapshotFile('/a.snap');
    assert.deepEqual(calls, [
      ['files', 'read', '/a.snap'],
      ['files', 'write', '/a.snap', 'new'],
      ['files', 'remove', '/a.snap'],
    ]);
  });

  it("writes Vitest's header, with the version it reads", () => {
    const { snapshots } = environment();
    assert.equal(snapshots.getVersion(), '1');
    assert.equal(
      snapshots.getHeader(),
      '// Vitest Snapshot v1, https://vitest.dev/guide/snapshot.html',
    );
  });
});

describe("an inline snapshot's frame", () => {
  type Frame = { file: string; method: string };
  const state = (infer: (stacks: Frame[]) => Frame | null) => ({
    _inferInlineSnapshotStack: infer,
  });

  it("is the first in the test file's own bundle, wherever Hermes put Vitest's frames", () => {
    const snapshot = state(() => ({ file: 'vitest.js', method: 'expect' }));
    inferInlineSnapshotFrames(snapshot, '/app/src/card.test.ts');
    const test = { file: 'http://localhost:8081/card.test.bundle//&platform=ios', method: 'test' };
    assert.equal(
      snapshot._inferInlineSnapshotStack([
        { file: 'http://localhost:8081/vitest-runtime.bundle', method: 'toMatchInlineSnapshot' },
        test,
        { file: 'http://localhost:8081/card.test.bundle', method: 'later' },
      ]),
      test,
    );
  });

  it("is Vitest's own choice when no frame is in the test's bundle", () => {
    const vitest = { file: 'vitest.js', method: 'expect' };
    const snapshot = state(function (this: unknown) {
      assert.equal(this, snapshot, "Vitest's own is called on its state");
      return vitest;
    });
    inferInlineSnapshotFrames(snapshot, '/app/src/card.test.ts');
    assert.equal(
      snapshot._inferInlineSnapshotStack([{ file: 'other.bundle', method: 'x' }]),
      vitest,
    );
  });

  it('leaves a state with no frame inference alone', () => {
    const snapshot: Record<string, unknown> = {};
    inferInlineSnapshotFrames(snapshot, '/app/src/card.test.ts');
    inferInlineSnapshotFrames(undefined, '/app/src/card.test.ts');
    assert.deepEqual(snapshot, {});
  });
});
