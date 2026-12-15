/**
 * `<tree-list>`: `flattenTree`'s rows on a `<virtual-list>`, each a `treeitem` drawn from the
 * caller's `treeItem` template, a press opening or closing a folder through `[(expanded)]`, and
 * `stickyLevels` pinning open folders.
 *
 * The tree is the one in `fixtures/tree-list.ts`: a list 300 wide and 400 along its axis, every
 * row 40, with `src` (row 0) and `src/lib` (row 1) open.
 */
import assert from 'node:assert/strict';
import { afterEach, before, beforeEach, describe, it } from 'node:test';
import type { Type, WritableSignal } from '@angular/core';
import type { TreeList, TreeRow } from '@ng-native/components';
import { fireEvent, render, settle, type FakeFabricNode } from '@ng-native/testing';
import { compileFixture } from './compile.ts';
import { holdStickySettle, type StickySettleClock } from './sticky-settle-clock.ts';

const WIDTH = 300;
const VIEWPORT = 400;
const ROW = 40;

interface FileNode {
  readonly path: string;
}

interface Instance {
  tree(): TreeList<FileNode>;
  open: WritableSignal<ReadonlySet<string>>;
  roots: WritableSignal<readonly FileNode[]>;
  stickyLevels: WritableSignal<number>;
  pressed: TreeRow<FileNode>[];
}

let clock: StickySettleClock;
beforeEach(() => {
  clock = holdStickySettle();
});
afterEach(() => clock.restore());

let mod: Record<string, unknown>;
before(async () => {
  mod = await compileFixture('fixtures/tree-list.ts');
});

describe('<tree-list>', () => {
  it('is a tree of treeitems, each with its level, place in its set and expanded state', async () => {
    const { list, row } = await boot();
    assert.equal(list().props['role'], 'tree');
    const props = (key: string) => {
      const node = row(key)!;
      return [
        node.props['role'],
        node.props['accessibilityLevel'],
        node.props['accessibilityPosInSet'],
        node.props['accessibilitySetSize'],
        (node.props['accessibilityState'] as { expanded?: boolean } | undefined)?.expanded,
      ];
    };
    assert.deepEqual(props('src'), ['treeitem', 1, 1, 3, true]);
    assert.deepEqual(props('src/lib'), ['treeitem', 2, 1, 2, true]);
    assert.deepEqual(props('src/lib/file0.ts'), ['treeitem', 3, 1, 20, undefined]);
  });

  it('draws each row from the treeItem template, given the node and its row', async () => {
    const { label } = await boot();
    assert.equal(label('src/lib'), '1 src/lib');
    assert.equal(label('src/lib/file0.ts'), '2 src/lib/file0.ts');
  });

  it('places the rows one after another at itemHeight', async () => {
    const { at } = await boot();
    assert.deepEqual([at('src'), at('src/lib'), at('src/lib/file0.ts')], [0, ROW, 2 * ROW]);
  });

  it('closes an open folder on a press, through [(expanded)], and tells the press', async () => {
    const { instance, row, at } = await boot();
    await fireEvent.press(row('src/lib')!);
    assert.deepEqual([...instance.open()], ['src'], "the app's signal follows");
    assert.equal(at('src/lib/file0.ts'), undefined, 'its files are gone');
    assert.equal(at('src/README.md'), 2 * ROW, 'the readme follows the folder');
    assert.deepEqual(
      instance.pressed.map((pressed) => [pressed.key, pressed.expanded]),
      [['src/lib', true]],
      'the row as it was pressed',
    );
  });

  it('opens a closed folder on a press', async () => {
    const { instance, row, at } = await boot();
    await fireEvent.press(row('src')!);
    await fireEvent.press(row('docs')!);
    assert.deepEqual([...instance.open()].sort(), ['docs', 'src/lib']);
    assert.equal(at('docs/intro.md'), 2 * ROW);
  });

  it('opens nothing on a press on a file, and tells the press', async () => {
    const { instance, row } = await boot();
    await fireEvent.press(row('src/lib/file0.ts')!);
    assert.deepEqual([...instance.open()], ['src', 'src/lib']);
    assert.deepEqual(
      instance.pressed.map((pressed) => pressed.key),
      ['src/lib/file0.ts'],
    );
  });

  it('closes nothing on a press where a folder repeats inside itself', async () => {
    const { instance, fabric, at } = await boot((page) => {
      const loop: { path: string; children: FileNode[] } = { path: 'loop', children: [] };
      loop.children.push(loop, { path: 'loop/file' });
      page.roots.set([loop]);
      page.open.set(new Set(['loop']));
    });
    const repeat = all(fabric.committed).find(
      (node) => node.props['nativeID'] === 'loop' && node.props['top'] === ROW,
    )!;
    assert.equal(
      (repeat.props['accessibilityState'] as { expanded?: boolean } | undefined)?.expanded,
      undefined,
      'the repeat is a leaf, not a closed folder',
    );
    await fireEvent.press(repeat);
    assert.deepEqual([...instance.open()], ['loop'], 'the folder it repeats stays open');
    assert.equal(at('loop/file'), 2 * ROW, 'and so do its contents');
  });

  it('keeps the view of a pinned folder that repeats inside itself as it scrolls', async () => {
    const { fabric, scroll } = await boot((page) => {
      const loop: { path: string; children: FileNode[] } = { path: 'loop', children: [] };
      const files = Array.from({ length: 30 }, (_, i) => ({ path: `loop/file${i}.ts` }));
      loop.children.push(loop, ...files);
      page.roots.set([loop]);
      page.open.set(new Set(['loop']));
      page.stickyLevels.set(1);
    });
    const pinned = (y: number) =>
      all(fabric.committed).find(
        (node) => node.props['nativeID'] === 'loop' && node.props['top'] === y,
      );
    const tag = pinned(0)!.reactTag;
    await scroll(200);
    assert.equal(pinned(200)?.reactTag, tag, 'the pinned folder keeps its view');
    await scroll(400);
    assert.equal(pinned(400)?.reactTag, tag, 'the pinned folder keeps its view');
    await scroll(600);
    assert.equal(pinned(600)?.reactTag, tag, 'and keeps it further down');
  });

  it('follows the app opening a folder', async () => {
    const { instance, at } = await boot();
    instance.open.set(new Set(['docs']));
    await settle();
    assert.equal(at('docs'), ROW);
    assert.equal(at('docs/lists.md'), 3 * ROW);
  });

  it('toggles a folder by its key', async () => {
    const { instance, at } = await boot();
    instance.tree().toggle('src');
    await settle();
    assert.deepEqual([...instance.open()], ['src/lib']);
    assert.equal(at('docs'), ROW);
  });

  it('pins no folder by default', async () => {
    const { at, scroll } = await boot();
    await scroll(200);
    assert.equal(at('src'), undefined, 'the folder scrolled away');
  });

  it('pins stickyLevels levels of open folders, each let go by the row after its contents', async () => {
    const { at, scroll } = await boot((page) => page.stickyLevels.set(2));
    await scroll(200);
    assert.equal(at('src'), 200, 'the folder is at the leading edge');
    assert.equal(at('src/lib'), 200 + ROW, 'its subfolder under it');
    // The readme, row 22 at 880, meets the subfolder's far edge under the folder at 840.
    await scroll(21 * ROW + 10);
    assert.equal(at('src'), 21 * ROW + 10, 'the folder is still pinned');
    assert.equal(at('src/lib'), 21 * ROW, 'the subfolder ends where the readme starts');
  });

  it('scrolls back to a pinned folder that is closed, under the folder it pins under', async () => {
    const { fabric, row, scroll } = await boot((page) => page.stickyLevels.set(2));
    await scroll(200);
    const before = fabric.commands.length;
    await fireEvent.press(row('src/lib')!);
    const scrolls = fabric.commands.slice(before).filter((command) => command.name === 'scrollTo');
    // `src/lib` is row 1, at 40, and `src` over it is 40: so the offset is 0.
    assert.deepEqual(
      scrolls.map((command) => command.args),
      [[0, 0, false]],
    );
  });

  it('scrolls back to a pinned folder that is closed where the list would not move on its own', async () => {
    const files = (name: string, count: number) =>
      Array.from({ length: count }, (_, i) => ({ path: `${name}${i}.ts` }));
    const { fabric, row, scroll } = await boot((page) => {
      page.stickyLevels.set(2);
      page.roots.update((roots) => [...files('before', 10), ...roots, ...files('after', 20)]);
    });
    // `src` is row 10 and `src/lib` row 11, at 440. Closed, the tree is still 35 rows, so an
    // offset of 640 stays in range: only the press brings `src/lib` back under `src`, to 400.
    await scroll(640);
    const before = fabric.commands.length;
    await fireEvent.press(row('src/lib')!);
    const scrolls = fabric.commands.slice(before).filter((command) => command.name === 'scrollTo');
    assert.deepEqual(
      scrolls.map((command) => command.args),
      [[0, 400, false]],
    );
  });

  it('does not scroll for a folder closed in place', async () => {
    const { fabric, row } = await boot((page) => page.stickyLevels.set(2));
    const before = fabric.commands.length;
    await fireEvent.press(row('src/lib')!);
    assert.equal(
      fabric.commands.slice(before).filter((command) => command.name === 'scrollTo').length,
      0,
    );
  });

  it('keeps the view of a folder it opens or closes, so focus stays on it', async () => {
    const { row } = await boot((page) => page.stickyLevels.set(2));
    const tag = row('src/lib')!.reactTag;
    await fireEvent.press(row('src/lib')!);
    assert.equal(row('src/lib')!.reactTag, tag, 'closed');
    await fireEvent.press(row('src/lib')!);
    assert.equal(row('src/lib')!.reactTag, tag, 'opened again');
  });

  it('takes a parked row out of keyboard focus', async () => {
    const { fabric, row } = await boot();
    await fireEvent.press(row('src')!);
    const parked = all(fabric.committed).filter(
      (n) => n.props['role'] === 'treeitem' && n.props['opacity'] === 0,
    );
    assert.ok(parked.length > 0, 'closing src parks rows');
    assert.deepEqual(
      parked.map((n) => n.props['focusable']),
      parked.map(() => false),
    );
  });

  it('pins only the outer levels stickyLevels allows', async () => {
    const { at, scroll } = await boot((page) => page.stickyLevels.set(1));
    await scroll(200);
    assert.equal(at('src'), 200);
    assert.equal(at('src/lib'), undefined, 'the subfolder scrolled away');
  });
});

async function boot(setUp?: (instance: Instance) => void) {
  const rendered = await render(mod['TreeListFixture'] as Type<unknown>);
  const fabric = rendered.fabric;
  const instance = rendered.instance as Instance;
  if (setUp) {
    setUp(instance);
    await settle();
  }
  const list = () => all(fabric.committed).find((n) => n.viewName === 'ScrollView')!;
  await fireEvent(list(), 'layout', { layout: { width: WIDTH, height: VIEWPORT } });
  /** A row in the window, and not one parked off screen for reuse. */
  const row = (key: string) =>
    all(fabric.committed).find((n) => n.props['nativeID'] === key && n.props['opacity'] !== 0);
  const at = (key: string) => row(key)?.props['top'];
  const label = (key: string) => {
    const node =
      row(key) && all(row(key)!.children).find((n) => n.props['nativeID'] === `label ${key}`);
    return node && textOf(node);
  };
  const scroll = (y: number) => fireEvent.scroll(list(), { contentOffset: { y } });
  return { instance, fabric, list, row, at, label, scroll };
}

function all(nodes: readonly FakeFabricNode[]): FakeFabricNode[] {
  return nodes.flatMap((node) => [node, ...all(node.children)]);
}

function textOf(node: FakeFabricNode): string {
  const own = typeof node.props['text'] === 'string' ? (node.props['text'] as string) : '';
  return own + node.children.map(textOf).join('');
}
