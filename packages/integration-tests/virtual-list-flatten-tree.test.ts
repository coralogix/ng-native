/**
 * Trees on `<virtual-list>`, from `flattenTree`: the visible nodes depth first, each with its
 * depth, its place among its siblings and whether it is open, and open folders pinned by
 * `[virtualListStickyLevel]` at their depth, until `[virtualListStickyEnd]` has a row outside
 * them push them off.
 *
 * The rendered tree is the one in `fixtures/virtual-tree.ts`: a list 300 wide and 400 along its
 * axis, every row 40, with `src` (row 0), `src/lib` (row 1) and `assets` (row 25) open.
 */
import assert from 'node:assert/strict';
import { afterEach, before, beforeEach, describe, it } from 'node:test';
import type { Type, WritableSignal } from '@angular/core';
import { flattenTree, type TreeRow } from '@ng-native/components';
import { fireEvent, render, settle, type FakeFabricNode } from '@ng-native/testing';
import { compileFixture } from './compile.ts';
import { holdStickySettle, type StickySettleClock } from './sticky-settle-clock.ts';

const WIDTH = 300;
const VIEWPORT = 400;
const ROW = 40;

interface Node {
  readonly id: string;
  readonly children?: readonly Node[];
}

const TREE: readonly Node[] = [
  { id: 'a', children: [{ id: 'a1', children: [{ id: 'a1x' }] }, { id: 'a2' }] },
  { id: 'b', children: [] },
  { id: 'c' },
];

const flatten = (expanded: Iterable<string>, roots: readonly Node[] = TREE) =>
  flattenTree(roots, {
    childrenOf: (node) => node.children,
    keyOf: (node) => node.id,
    expanded: new Set(expanded),
  });

const keys = (rows: readonly TreeRow<Node>[]) => rows.map((row) => row.key);

describe('flattenTree', () => {
  it('gives only the roots when nothing is open', () => {
    assert.deepEqual(keys(flatten([])), ['a', 'b', 'c']);
  });

  it("puts an open node's children after it, depth first", () => {
    assert.deepEqual(keys(flatten(['a', 'a1'])), ['a', 'a1', 'a1x', 'a2', 'b', 'c']);
  });

  it('leaves out the subtree of a closed node, even with its descendants open', () => {
    assert.deepEqual(keys(flatten(['a1'])), ['a', 'b', 'c']);
  });

  it('gives each row its depth and parent', () => {
    const rows = flatten(['a', 'a1']);
    assert.deepEqual(
      rows.map((row) => [row.key, row.depth, row.parentKey]),
      [
        ['a', 0, null],
        ['a1', 1, 'a'],
        ['a1x', 2, 'a1'],
        ['a2', 1, 'a'],
        ['b', 0, null],
        ['c', 0, null],
      ],
    );
  });

  it('gives each row its place among its siblings, from 1, and how many there are', () => {
    const rows = flatten(['a', 'a1']);
    assert.deepEqual(
      rows.map((row) => [row.key, row.posInSet, row.setSize]),
      [
        ['a', 1, 3],
        ['a1', 1, 2],
        ['a1x', 1, 1],
        ['a2', 2, 2],
        ['b', 2, 3],
        ['c', 3, 3],
      ],
    );
  });

  it('takes an empty array of children for a folder and none for a leaf', () => {
    const rows = flatten(['b', 'c']);
    const of = (key: string) => rows.find((row) => row.key === key)!;
    assert.deepEqual([of('b').expandable, of('b').expanded], [true, true], 'an empty folder');
    assert.deepEqual(
      [of('c').expandable, of('c').expanded],
      [false, false],
      'a leaf, its key open',
    );
    assert.deepEqual(keys(rows), ['a', 'b', 'c'], 'neither adds a row');
  });

  it('keeps each node as its row item', () => {
    const [first] = flatten([]);
    assert.equal(first!.item, TREE[0]);
  });

  it('shows a node that is its own descendant as a leaf where it repeats', () => {
    const loop: { id: string; children: Node[] } = { id: 'loop', children: [] };
    loop.children.push(loop, { id: 'leaf' });
    const rows = flatten(['loop'], [loop]);
    assert.deepEqual(
      rows.map((row) => [row.key, row.rowKey, row.depth, row.expandable, row.expanded]),
      [
        ['loop', 'loop', 0, true, true],
        ['loop', '["loop","loop"]', 1, false, false],
        ['leaf', 'leaf', 1, false, false],
      ],
    );
  });

  it('flattens a tree deeper than the call stack goes', () => {
    const depth = 20_000;
    let node: Node = { id: `n${depth}` };
    for (let i = depth - 1; i >= 0; i--) node = { id: `n${i}`, children: [node] };
    const rows = flatten(
      Array.from({ length: depth }, (_, i) => `n${i}`),
      [node],
    );
    assert.equal(rows.length, depth + 1);
    assert.deepEqual([rows.at(-1)!.key, rows.at(-1)!.depth], [`n${depth}`, depth]);
  });

  it('gives no rows for no roots', () => {
    assert.deepEqual(flatten(['a'], []), []);
  });
});

let clock: StickySettleClock;
beforeEach(() => {
  clock = holdStickySettle();
});
afterEach(() => clock.restore());

let mod: Record<string, unknown>;
before(async () => {
  mod = await compileFixture('fixtures/virtual-tree.ts');
});

interface Instance {
  expanded: WritableSignal<ReadonlySet<string>>;
}

describe('a tree on a virtual list, from flattenTree', () => {
  it('pins an open folder and its open subfolder while the files scroll', async () => {
    const { at, scroll } = await boot();
    await scroll(200);
    assert.equal(at('src'), 200, 'the folder is at the leading edge');
    assert.equal(at('src/lib'), 200 + ROW, 'its subfolder under it');
    assert.equal(at('src/lib/file10.ts'), (2 + 10) * ROW, 'and the files scroll');
  });

  it('pushes the subfolder off with the file after its contents, while the folder stays', async () => {
    const { at, scroll } = await boot();
    // The readme, row 22 at 880, meets the subfolder's far edge under the folder at 840.
    await scroll(21 * ROW + 10);
    assert.equal(at('src'), 21 * ROW + 10, 'the folder is still pinned');
    assert.equal(at('src/lib'), 21 * ROW, 'the subfolder ends where the readme starts');
  });

  it('pushes the folder off with a closed folder after it at its depth', async () => {
    const { at, scroll } = await boot();
    // Closed `docs`, row 23 at 920, meets `src`'s far edge at 880.
    await scroll(22 * ROW + 10);
    assert.equal(at('src'), 22 * ROW, 'the folder ends where docs starts');
  });

  it('stops rendering folders pushed past the edge by rows that do not pin', async () => {
    const { at, row, scroll } = await boot();
    // Past `docs`, row 23 at 920, which pushed `src` off, and short of `assets` at 1000.
    await scroll(23 * ROW + 20);
    assert.equal(row('src'), undefined, 'the folder is no longer rendered');
    assert.equal(row('src/lib'), undefined, 'nor its subfolder');
    assert.equal(at('package.json'), 24 * ROW, 'the rows in the window are');
  });

  it('pins the next open folder in place of the last', async () => {
    const { at, scroll } = await boot();
    await scroll(25 * ROW + 100);
    assert.equal(at('assets'), 25 * ROW + 100);
    assert.equal(at('assets/image5.png'), (26 + 5) * ROW, 'its images scroll');
  });

  it('shows the rows of a folder opened, and drops them when it is closed', async () => {
    const { instance, at } = await boot();
    instance.expanded.set(new Set(['docs']));
    await settle();
    assert.equal(at('docs'), ROW, 'docs follows src, now closed');
    assert.equal(at('docs/intro.md'), 2 * ROW);
    assert.equal(at('docs/lists.md'), 3 * ROW);
    assert.equal(at('src/lib'), undefined, "src's rows are gone");
    instance.expanded.set(new Set());
    await settle();
    assert.equal(at('docs/intro.md'), undefined);
    assert.equal(at('package.json'), 2 * ROW);
  });

  it("commits each row's level, place in its set and expanded state", async () => {
    const { row } = await boot();
    const props = (key: string) => {
      const node = row(key)!;
      return [
        node.props['accessibilityLevel'],
        node.props['accessibilityPosInSet'],
        node.props['accessibilitySetSize'],
        (node.props['accessibilityState'] as { expanded?: boolean } | undefined)?.expanded,
      ];
    };
    assert.deepEqual(props('src'), [1, 1, 4, true]);
    assert.deepEqual(props('src/lib'), [2, 1, 2, true]);
    assert.deepEqual(props('src/lib/file0.ts'), [3, 1, 20, undefined]);
  });
});

async function boot() {
  const rendered = await render(mod['VirtualTree'] as Type<unknown>);
  const fabric = rendered.fabric;
  const scrollView = () => all(fabric.committed).find((n) => n.viewName === 'ScrollView')!;
  await fireEvent(scrollView(), 'layout', { layout: { width: WIDTH, height: VIEWPORT } });
  /** A row in the window, and not one parked off screen for reuse. */
  const row = (key: string) =>
    all(fabric.committed).find((n) => n.props['nativeID'] === key && n.props['opacity'] !== 0);
  const at = (key: string) => row(key)?.props['top'];
  const scroll = (y: number) => fireEvent.scroll(scrollView(), { contentOffset: { y } });
  return { instance: rendered.instance as Instance, row, at, scroll };
}

function all(nodes: readonly FakeFabricNode[]): FakeFabricNode[] {
  return nodes.flatMap((node) => [node, ...all(node.children)]);
}
