/**
 * The aggregate jobs an org admin marks as required checks on `main`. Path filters skip jobs, and a
 * skipped required check stays pending, so each pull request workflow ends in one job that needs
 * every other job and passes unless one failed or was cancelled. A job added to a workflow without
 * being added to that job's `needs` would fall outside the gate, silently.
 *
 * `wpt.yml` is not here: its path filter is on the workflow, so on most pull requests it creates no
 * check at all, and no aggregate job inside it can run to be required.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const gates = {
  'ci.yml': 'ci-ok',
  'native.yml': 'native-ok',
  'device-tests.yml': 'device-tests-ok',
  'desktop.yml': 'desktop-ok',
};

const read = (workflow: string) =>
  readFileSync(new URL(`../../.github/workflows/${workflow}`, import.meta.url), 'utf8').split('\n');

/** The job ids, and the block of lines each owns, under the top-level `jobs:` key. */
function jobs(lines: string[]): Map<string, string[]> {
  const start = lines.indexOf('jobs:');
  assert.notEqual(start, -1, 'no jobs: key');
  const found = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    const id = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line)?.[1];
    if (id) found.set(id, (current = []));
    else current?.push(line);
  }
  return found;
}

/** The ids in a block-style `needs:` list (`      - id`). */
function needs(block: string[]): string[] {
  const at = block.indexOf('    needs:');
  assert.notEqual(at, -1, 'the aggregate job has no block-style needs:');
  const ids: string[] = [];
  for (const line of block.slice(at + 1)) {
    const id = /^ {6}- ([A-Za-z0-9_-]+)\s*$/.exec(line)?.[1];
    if (!id) break;
    ids.push(id);
  }
  return ids;
}

describe('the aggregate check of each pull request workflow', () => {
  for (const [workflow, gate] of Object.entries(gates)) {
    it(`${workflow}: ${gate} needs every other job`, () => {
      const all = jobs(read(workflow));
      const block = all.get(gate);
      assert.ok(block, `${workflow} has no ${gate} job`);
      const others = [...all.keys()].filter((id) => id !== gate).sort();
      assert.deepEqual(needs(block).sort(), others);
    });

    it(`${workflow}: ${gate} always runs, is named for its id, and fails on anything but success or skipped`, () => {
      const block = jobs(read(workflow)).get(gate)!;
      assert.ok(block.includes('    if: always()'));
      assert.ok(block.includes(`    name: ${gate}`));
      const body = block.join('\n');
      assert.match(body, /\.result == "success" or \.result == "skipped"/);
    });
  }
});
