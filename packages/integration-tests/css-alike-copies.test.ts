/**
 * Alike copies: within one commit, a new element that is alike a sibling made before it, in
 * itself and in everything it holds, is made as a copy of what that sibling was made as, rather
 * than matched, styled, merged and laid out again. A list's rows are worked out once for each
 * way they differ rather than once each.
 *
 * Each case is run twice, copying and not, and the two must commit the same tree after every
 * step: nothing one element was made as may reach another that differs from it in anything the
 * engine reads. Where a case says copying happens, it checks that it did, so the comparison is
 * of something copied.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Engine, registerViewName, type EngineNode, type StyleSheet } from '@ng-native/fabric';
import { compileCss, createFakeFabric, type FakeFabricNode } from '@ng-native/testing';
import { ALIKE_FIELDS, alikeCheck, alikeStats, setAlikeCopies } from '../fabric/src/engine.ts';

const BASE = { width: 400, height: 800, colorScheme: 'light' as const };

/** A committed tree as plain data, for two runs to be compared. */
function snapshot(nodes: readonly FakeFabricNode[]): unknown[] {
  return nodes.map((node) => ({
    view: node.viewName,
    props: JSON.parse(
      JSON.stringify(node.props, (_, value) => (typeof value === 'function' ? '<fn>' : value)),
    ),
    children: snapshot(node.children),
  }));
}

/** What the engine notes of the nodes a commit made or changed: see `Engine.noteCopy`. */
const NOTED = ['changed', 'movedBoxes', 'grownBoxes', 'restyled'] as const;

/** The engine's own, which a test here reads to compare a copy with a node made on its own. */
type Inner = Record<(typeof NOTED)[number], Set<EngineNode>> & {
  mergeProps: (...given: unknown[]) => unknown;
};

/** Every node under `node`. */
const under = (node: EngineNode): EngineNode[] =>
  node.childList.flatMap((child) => [child, ...under(child)]);

interface Scene {
  readonly engine: Engine;
  readonly fabric: ReturnType<typeof createFakeFabric>;
  /** An element with `classes` appended to `parent`. */
  add(parent: EngineNode, classes: string, tag?: string): EngineNode;
  /** A text element with `classes` and the words `text`, appended to `parent`. */
  text(parent: EngineNode, classes: string, text: string): EngineNode;
  /** Commit, and keep what was committed for the comparison. */
  commit(): void;
}

/**
 * That `expected` nodes were copies, or that some were. Not asked in the run that checks each copy
 * (`layout-asks-check.mjs`), where what would be a copy is made on its own and compared.
 */
function copies(copied: number, expected?: number): void {
  if (alikeCheck) return;
  if (expected === undefined) assert.ok(copied > 0, 'nothing was copied');
  else assert.equal(copied, expected);
}

/**
 * Run `steps` copying and not, and compare each commit: the tree committed, and how many views
 * were created and cloned to commit it. Answers how many nodes were copies.
 */
function compare(css: string | StyleSheet, steps: (scene: Scene) => void): number {
  const run = (copy: boolean) => {
    setAlikeCopies(copy);
    try {
      const fabric = createFakeFabric();
      const globalStyles =
        typeof css === 'string' ? (compileCss(css, 'app.css') as StyleSheet) : css;
      const engine = new Engine(fabric, 1, { globalStyles, conditions: BASE });
      const commits: unknown[] = [];
      const merges: number[] = [];
      alikeStats.copied = 0;
      const inner = engine as unknown as Inner;
      const mergeProps = inner.mergeProps;
      let merged = 0;
      inner.mergeProps = function (this: unknown, ...given: unknown[]) {
        merged++;
        return mergeProps.apply(this, given);
      };
      const scene: Scene = {
        engine,
        fabric,
        add(parent, classes, tag = 'view') {
          const node = engine.createElement(tag);
          if (classes) engine.setClasses(node, classes);
          engine.appendChild(parent, node);
          return node;
        },
        text(parent, classes, text) {
          const node = scene.add(parent, classes, 'text');
          engine.appendChild(node, engine.createText(text));
          return node;
        },
        commit() {
          const before = new Map(under(engine.root).map((node) => [node, node.styleCache]));
          merged = 0;
          engine.commit();
          merges.push(merged);
          commits.push({
            tree: snapshot(fabric.committed),
            calls: { ...fabric.calls },
            // The nodes there before that were styled again, and what the engine noted of each
            // node it made or changed, for the layouts it settles after.
            restyled: [...before].filter(([node, style]) => node.styleCache !== style).length,
            noted: NOTED.map((name) => inner[name].size),
          });
        },
      };
      steps(scene);
      return { commits, merges, copied: alikeStats.copied };
    } finally {
      setAlikeCopies(true);
    }
  };
  const off = run(false);
  const on = run(true);
  assert.equal(off.copied, 0, 'nothing is copied with copying off');
  assert.deepEqual(on.commits, off.commits);
  // A copy is merged by no commit that would not have merged it made on its own.
  on.merges.forEach((count, at) => {
    assert.ok(
      count <= off.merges[at]!,
      `commit ${at} merged ${count} nodes, not ${off.merges[at]}`,
    );
  });
  return on.copied;
}

const LIST = `
  .list { flex: 1; padding: 12px; }
  .row { flex-direction: row; padding: 6px 10px; border-radius: 8px; margin-bottom: 4px; }
  .tint-0 { background-color: #1c1c1e; }
  .tint-1 { background-color: #232326; }
  .id { width: 60px; color: #8e8e93; font-size: 12px; }
  .label { color: #e5e5ea; font-size: 12px; }
`;

interface Row {
  row: EngineNode;
  id: EngineNode;
  label: EngineNode;
}

/** The benchmark's rows: a view with an id and a label in it, tinted by turns. */
function rows(scene: Scene, list: EngineNode, count: number, from = 0): Row[] {
  const made: Row[] = [];
  for (let at = from; at < from + count; at++) {
    const row = scene.add(list, `row tint-${at % 2}`);
    made.push({
      row,
      id: scene.text(row, 'id', String(at)),
      label: scene.text(row, 'label', `pretty red table ${at}`),
    });
  }
  return made;
}

describe('alike copies', () => {
  it('makes a list of alike rows once for each way they differ', () => {
    const copied = compare(LIST, (s) => {
      const made = rows(s, s.add(s.engine.root, 'list'), 50);
      s.commit();
      // Copied or not, each has a style of its own under its own parent's, as one resolved has.
      const [first, copy] = [made[0]!, made[2]!];
      const [style, label] = [copy.row.styleCache!, copy.label.styleCache!];
      assert.notEqual(style, first.row.styleCache);
      assert.notEqual(style.context, first.row.styleCache!.context);
      assert.equal(style.scope, style.context);
      assert.equal(style.style, first.row.styleCache!.style);
      assert.equal(label.parentContext, style.context);
      assert.equal(label.parentScope, style.scope);
      assert.equal(copy.row.styleDirty || copy.label.styleDirty, false);
      // And the engine counts each copy among the nodes it created.
      assert.equal(s.engine.stats.createdNodes, 1 + 50 * 5);
      assert.equal(s.engine.stats.copiedNodes, alikeStats.copied);
    });
    // Every row but the first of each tint, with the two texts and the two runs of text in it.
    copies(copied, (50 - 2) * 5);
  });

  it('copies the rows added in a later commit from the first of them', () => {
    const copied = compare(LIST, (s) => {
      const list = s.add(s.engine.root, 'list');
      rows(s, list, 2);
      s.commit();
      rows(s, list, 10, 2);
      s.commit();
    });
    copies(copied, (10 - 2) * 5);
  });

  it('copies nothing to an element whose own props differ', () => {
    const copied = compare(LIST, (s) => {
      const made = rows(s, s.add(s.engine.root, 'list'), 12);
      s.engine.setProp(made[2]!.row, 'testID', 'two');
      s.engine.setProp(made[3]!.row, 'style', { opacity: 0.5 });
      s.engine.setProp(made[4]!.row, 'pointerEvents', 'none');
      s.engine.setProp(made[5]!.label, 'numberOfLines', 2);
      s.engine.setProp(made[6]!.label, 'accessible', true);
      s.engine.setProp(made[7]!.id, 'style', { color: 'red' });
      s.engine.setBoundStyle(made[8]!.row, 'opacity', 0.5);
      s.engine.setCustomProperty(made[9]!.row, '--gap', '4px');
      s.engine.setBoundStyle(made[10]!.label, 'color', 'red');
      s.commit();
    });
    copies(copied);
  });

  it('copies rows that set the same prop to the same value', () => {
    const copied = compare(LIST, (s) => {
      const made = rows(s, s.add(s.engine.root, 'list'), 8);
      for (const { row, label } of made) {
        s.engine.setProp(row, 'accessibilityRole', 'button');
        s.engine.setProp(label, 'numberOfLines', 1);
      }
      s.commit();
    });
    copies(copied, (8 - 2) * 5);
  });

  it('tells a text of one word from one of many', () => {
    compare('.t { font-size: 12px; } .e { font-size: 12px; text-overflow: ellipsis; }', (s) => {
      const list = s.add(s.engine.root, '');
      for (const words of ['one', 'two words', 'three', 'four more words', ' ', 'x']) {
        s.text(list, 't', words);
        s.text(list, 'e', words);
      }
      s.commit();
    });
  });

  it('copies a text holding a run of its own, and the run', () => {
    const copied = compare('.t { font-size: 12px; } .tall { line-height: 40px; }', (s) => {
      const list = s.add(s.engine.root, '');
      s.text(list, 't', 'plain words');
      for (let at = 0; at < 3; at++) {
        const nested = s.text(list, 't', 'words and ');
        s.text(nested, 'tall', 'a tall run');
      }
      s.text(list, 't', 'plain words');
      s.commit();
    });
    // The second and third texts with a run, each two texts and their words, and the last plain one.
    copies(copied, 2 * 4 + 2);
  });

  it('copies nothing to an element with another number of children, or another kind', () => {
    compare(LIST, (s) => {
      const list = s.add(s.engine.root, 'list');
      const made = rows(s, list, 6);
      s.text(made[2]!.row, 'label', 'a third text');
      s.add(made[3]!.row, 'id');
      s.engine.appendChild(made[4]!.id, s.engine.createText(' and more'));
      s.engine.appendChild(made[5]!.row, s.engine.createAnchor());
      s.commit();
    });
  });

  it('copies rows that hold an anchor in the same place', () => {
    const copied = compare(LIST, (s) => {
      const list = s.add(s.engine.root, 'list');
      for (let at = 0; at < 6; at++) {
        const row = s.add(list, 'row tint-0');
        s.text(row, 'id', String(at));
        s.engine.appendChild(row, s.engine.createAnchor());
        s.text(row, 'label', 'pretty red table');
      }
      s.commit();
    });
    copies(copied, 5 * 5);
  });

  it('draws an uncoloured border in each parent text colour', () => {
    const css = '.red { color: red; } .blue { color: blue; } .box { border-width: 1px; }';
    compare(css, (s) => {
      for (const tint of ['red', 'blue', 'red']) {
        const parent = s.add(s.engine.root, tint);
        s.add(parent, 'box');
        s.add(parent, 'box');
        s.add(parent, 'box');
      }
      s.commit();
    });
  });

  it('aligns each text by the direction written over it', () => {
    compare('.t { font-size: 12px; text-align: start; }', (s) => {
      const left = s.add(s.engine.root, '');
      const right = s.add(s.engine.root, '');
      s.engine.setProp(right, 'style', { direction: 'rtl' });
      for (const parent of [left, right, left, right]) s.text(parent, 't', 'some words');
      s.commit();
    });
  });

  it('keeps what the layout of each box reads its own', () => {
    const css = `
      .list { flex-direction: row; width: 300px; }
      .share { width: 50%; }
      .basis { flex-basis: 40%; }
      .tall { height: 50%; }
      .ratio { aspect-ratio: 2; width: 20px; }
      .moved { transform: translateX(4px); }
      .turned { rotate: 10deg; }
      .grow { flex: 1; }
      .fit { width: fit-content; }
      .auto { min-width: auto; flex: 1; }
      .placed { position: absolute; left: 0; right: 0; width: fit-content; }
    `;
    compare(css, (s) => {
      const list = s.add(s.engine.root, 'list');
      const names = ['share', 'basis', 'tall', 'ratio', 'moved', 'turned', 'grow', 'fit', 'auto'];
      for (const name of [...names, 'placed']) {
        for (let at = 0; at < 3; at++) {
          s.add(list, name);
          s.text(s.add(list, name), '', 'in it');
        }
      }
      const column = s.add(s.engine.root, 'sized');
      for (const name of ['basis', 'tall', 'grow', 'fit']) {
        for (let at = 0; at < 3; at++) s.add(column, name);
      }
      s.commit();
    });
  });

  it('keeps a row whose items share its width, and each item, their own', () => {
    const css = `
      .table { width: 300px; }
      .line { flex-direction: row; }
      .cell { flex: 1; min-width: auto; }
      .half { width: 50%; }
    `;
    compare(css, (s) => {
      const table = s.add(s.engine.root, 'table');
      for (let at = 0; at < 4; at++) {
        const line = s.add(table, 'line');
        s.text(s.add(line, 'cell'), '', `cell ${at}`);
        s.text(s.add(line, 'cell'), '', 'another cell');
        s.add(line, 'half');
      }
      s.commit();
      s.engine.commit();
      s.commit();
    });
  });

  it('keeps a share of a height its own', () => {
    const css = '.sized { height: 100px; } .loose { flex-direction: row; } .half { height: 50%; }';
    const copied = compare(css, (s) => {
      for (const parent of [s.add(s.engine.root, 'sized'), s.add(s.engine.root, 'loose')]) {
        for (let at = 0; at < 3; at++) {
          const box = s.add(parent, '');
          s.add(box, 'half');
          s.add(box, 'half');
        }
      }
      s.commit();
    });
    // The second half in each box, and no box: each is the one a share of a height is of.
    copies(copied, 6);
  });

  it('eases each element from where it was, and copies none that eases', () => {
    const css = '.row { opacity: 1; transition: opacity 200ms; } .row.off { opacity: 0; }';
    const copied = compare(css, (s) => {
      const list = s.add(s.engine.root, '');
      const made = [s.add(list, 'row'), s.add(list, 'row'), s.add(list, 'row')];
      s.commit();
      s.engine.setClasses(made[1]!, 'row off');
      for (let at = 0; at < 3; at++) {
        s.add(list, 'row');
        s.add(list, 'row off');
      }
      s.commit();
      s.engine.setClasses(made[2]!, 'row off');
      s.commit();
    });
    copies(copied, 0);
  });

  it('commits what changes after a copy as it would for an element made on its own', () => {
    const copied = compare(LIST, (s) => {
      const list = s.add(s.engine.root, 'list');
      const made = rows(s, list, 10);
      s.commit();
      // A copy, and the row it was copied from: neither follows the other.
      s.engine.setClasses(made[4]!.row, 'row tint-1');
      s.engine.setClasses(made[0]!.label, 'id');
      s.engine.setText(made[6]!.label.childList[0]!, 'one');
      s.engine.setProp(made[5]!.row, 'testID', 'five');
      s.engine.setProp(made[8]!.id, 'style', { color: 'red' });
      rows(s, list, 10, 10);
      s.commit();
      s.engine.removeChild(list, made[0]!.row);
      s.engine.removeChild(made[7]!.row, made[7]!.id);
      s.text(made[9]!.row, 'label', 'a third text');
      s.engine.insertBefore(list, made[3]!.row, made[1]!.row);
      rows(s, list, 4, 20);
      s.commit();
    });
    copies(copied);
  });

  it('notes each copy for the layouts settled after the commit, as one made on its own', () => {
    // A share of a width is what has the engine note the boxes a commit made and moved.
    const css = '.line { flex-direction: row; } .half { width: 50%; } .row { padding: 4px; }';
    const copied = compare(css, (s) => {
      // An item of a row, as wide as the half-width box in it: fitted to what it holds.
      s.add(s.add(s.add(s.engine.root, 'line'), ''), 'half');
      const list = s.add(s.engine.root, '');
      for (let at = 0; at < 3; at++) s.text(s.add(list, 'row'), '', `words ${at}`);
      s.commit();
      for (let at = 3; at < 6; at++) s.text(s.add(list, 'row'), '', `words ${at}`);
      s.commit();
    });
    copies(copied, 2 * 3 + 2 * 3);
  });

  it('restyles a copy when what it inherits changes', () => {
    const css = `
      .list { color: red; font-size: 12px; }
      .list.night { color: blue; font-size: 14px; }
      .row { border-width: 1px; }
      .label { font-weight: bold; }
    `;
    const copied = compare(css, (s) => {
      const list = s.add(s.engine.root, 'list');
      for (let at = 0; at < 5; at++) s.text(s.add(list, 'row'), 'label', `words ${at}`);
      s.commit();
      s.engine.setClasses(list, 'list night');
      s.commit();
      s.engine.updateConditions({ ...BASE, colorScheme: 'dark' });
      s.commit();
    });
    copies(copied, 4 * 3);
  });

  it('copies nothing a rule asks its place among its siblings of', () => {
    const css = `
      .row { padding: 4px; }
      .row:first-child { padding: 8px; }
      .row:nth-child(odd) { opacity: 0.5; }
      .row + .row { margin-top: 2px; }
      .row:last-child { margin-bottom: 6px; }
      .cell:only-child { flex: 1; }
    `;
    compare(css, (s) => {
      const list = s.add(s.engine.root, '');
      for (let at = 0; at < 8; at++) {
        const row = s.add(list, 'row');
        s.add(row, 'cell');
        if (at % 2) s.add(row, 'cell');
      }
      s.commit();
    });
  });

  it('copies nothing a rule asks its siblings of, whatever it holds', () => {
    // What a row holds shares what it matched, which gives the row over it a key to share by.
    const css = '.row ~ .row { border-top-width: 3px } .label { opacity: 0.5 }';
    compare(css, (s) => {
      const list = s.add(s.engine.root, '');
      for (let at = 0; at < 6; at++) s.text(s.add(list, 'row'), 'label', 'words');
      s.commit();
    });
  });

  it('copies nothing a rule asks what it holds of', () => {
    const css =
      '.row { padding: 4px; } .row:has(.on) { opacity: 0.5; } .row:empty { height: 4px; }';
    compare(css, (s) => {
      const list = s.add(s.engine.root, '');
      for (let at = 0; at < 8; at++) {
        const row = s.add(list, 'row');
        if (at % 3) s.add(row, at % 2 ? 'cell on' : 'cell');
      }
      s.commit();
    });
  });

  it('copies nothing a hover rule reads', () => {
    compare('.row { opacity: 1; } .lit:hover { opacity: 0.5; }', (s) => {
      const list = s.add(s.engine.root, '');
      for (const classes of ['row', 'row lit', 'row', 'row lit', 'row', 'row lit']) {
        s.add(list, classes);
      }
      s.commit();
    });
  });

  it('copies rows in a scroll view, and a list in each row', () => {
    const css = `
      .scroll { flex: 1; overflow: scroll; }
      .row { padding: 4px; }
      .chips { flex-direction: row; gap: 4px; }
      .chip { padding: 2px 6px; border-radius: 4px; background-color: #333; }
    `;
    const copied = compare(css, (s) => {
      const scroll = s.add(s.engine.root, 'scroll', 'scroll-view');
      for (let at = 0; at < 6; at++) {
        const row = s.add(scroll, 'row');
        const chips = s.add(row, 'chips');
        for (let chip = 0; chip < 3; chip++) s.text(chips, 'chip', `chip ${chip}`);
      }
      s.commit();
    });
    // In the first row, the second and third chips; then each later row whole.
    copies(copied, 2 * 2 + 5 * (2 + 3 * 2));
  });

  it('gives each copy the events its own listeners ask for', () => {
    const copied = compare(LIST, (s) => {
      const list = s.add(s.engine.root, 'list');
      const made = rows(s, list, 6);
      for (const { row } of made.slice(0, 4)) s.engine.setEventListener(row, 'topLayout', () => {});
      s.engine.setEventListener(made[5]!.row, 'topClick', () => {});
      s.commit();
    });
    copies(copied);
  });

  it('copies from the rows a list goes on with, after rows unlike them', () => {
    const copied = compare(LIST, (s) => {
      const list = s.add(s.engine.root, 'list');
      // More kinds of row than are kept to copy from, each only once.
      for (let at = 0; at < 6; at++) s.add(list, `row lead-${at}`);
      rows(s, list, 20);
      s.commit();
    });
    copies(copied, (20 - 2) * 5);
  });

  it('copies nothing to an element with an attribute of its own that a selector reads', () => {
    compare('.row { padding: 4px; } .row[data-k="1"] { width: 1px; }', (s) => {
      const made = rows(s, s.add(s.engine.root, 'list'), 6);
      s.engine.keepAttribute(made[3]!.row, 'data-k', '1');
      s.engine.keepAttribute(made[4]!.row, 'data-k', '2');
      s.commit();
    });
  });

  it('copies nothing to an element in a state of its own', () => {
    const states = compileCss('.row:checked { width: 2px } .row { padding: 4px }', 'app.css', {
      generated: true,
    }) as StyleSheet;
    const copied = compare(states, (s) => {
      const made = rows(s, s.add(s.engine.root, 'list'), 8);
      s.engine.setControlState(made[3]!.row, 'checked', true);
      s.engine.setControlState(made[5]!.row, 'checked', false);
      s.commit();
    });
    copies(copied);
  });

  it('copies nothing to an element that holds a node made before', () => {
    const copied = compare(LIST, (s) => {
      const list = s.add(s.engine.root, 'list');
      const spare = s.text(s.engine.root, 'label', 'made already');
      s.commit();
      const made = rows(s, list, 4);
      // The last row holds a text that has a view already, where the others hold a new one.
      s.engine.removeChild(made[3]!.row, made[3]!.label);
      s.engine.appendChild(made[3]!.row, spare);
      s.commit();
    });
    // The third row, from the first: the second is of another tint, and the last is not copied.
    copies(copied, 5);
  });

  it('copies nothing from a row a share of its width is noted on', () => {
    const css = '.table { width: 300px; } .line { flex-direction: row; } .half { width: 50%; }';
    const copied = compare(css, (s) => {
      const table = s.add(s.engine.root, 'table');
      for (let at = 0; at < 4; at++) s.add(s.add(table, 'line'), 'half');
      s.commit();
    });
    copies(copied, 0);
  });

  it('commits texts made beside one made again, after a font came for it, as each on its own', () => {
    const css = '.t { font-family: Fancy; font-size: 12px; } .gone { display: none; }';
    compare(css, (s) => {
      const list = s.add(s.engine.root, 'list');
      s.text(list, 't', 'drawn before the face came');
      s.commit();
      // Laid out again for the face, with a cap of its own that a text made later has none of.
      s.engine.fontsRegistered(new Set(['Fancy']));
      s.commit();
      s.engine.setClasses(list, 'list gone');
      s.commit();
      // Made again with the list, beside texts made for the first time.
      s.engine.setClasses(list, 'list');
      for (let at = 0; at < 3; at++) s.text(list, 't', 'drawn before the face came');
      s.commit();
    });
  });

  it('copies nothing to a view that takes its text as a prop', () => {
    const forget = registerViewName('x-titled', 'XTitled', undefined, { textContent: 'title' });
    try {
      const copied = compare('.titled { padding: 4px; }', (s) => {
        const list = s.add(s.engine.root, '');
        for (const title of ['one', 'two', 'three']) {
          s.engine.appendChild(s.add(list, 'titled', 'x-titled'), s.engine.createText(title));
        }
        s.commit();
      });
      copies(copied, 0);
    } finally {
      forget();
    }
  });

  it('copies no field, no modal, and nothing with a style or a size of its own', () => {
    const shared = { opacity: 0.5 };
    const size = { width: 30, height: 10 };
    const cases: [string, (s: Scene, node: EngineNode) => void][] = [
      ['text-input', () => {}],
      ['modal', () => {}],
      ['view', (s, node) => s.engine.setProp(node, 'style', shared)],
      ['view', (s, node) => s.engine.setProp(node, 'styleOverride', shared)],
      ['view', (s, node) => s.engine.setProp(node, 'intrinsicSize', size)],
    ];
    for (const [tag, given] of cases) {
      const copied = compare('.item { padding: 4px; }', (s) => {
        const list = s.add(s.engine.root, '');
        for (let at = 0; at < 4; at++) given(s, s.add(list, 'item', tag));
        s.commit();
      });
      copies(copied, 0);
    }
  });

  it('copies nothing once a sheet draws a box, or asks for a layout of CSS', () => {
    const drawn = compileCss('.row { padding: 4px; } .mark::before { content: "x"; }', 'app.css', {
      generated: true,
    }) as StyleSheet;
    const block = '.row { padding: 4px; } .page { display: block; }';
    for (const css of [drawn, block]) {
      const copied = compare(css, (s) => {
        s.add(s.engine.root, 'mark page');
        const list = s.add(s.engine.root, 'list');
        for (let at = 0; at < 4; at++) s.add(list, 'row');
        s.commit();
      });
      copies(copied, 0);
    }
  });

  it('copies from a row made after what is matched was forgotten in the commit, not one before', () => {
    const copied = compare(LIST, (s) => {
      rows(s, s.add(s.engine.root, 'list'), 10);
      // As a child list changing while the commit runs forgets it: once, as the fourth row is made.
      const createNode = s.fabric.createNode;
      let forgotten = false;
      s.fabric.createNode = (...given) => {
        if (!forgotten && alikeStats.copied === 10) {
          forgotten = true;
          (s.engine as unknown as { styles: { forgetShared(): void } }).styles.forgetShared();
        }
        return createNode(...given);
      };
      s.commit();
    });
    // The third and fourth rows, then the seventh on: the fifth and sixth are made on their own.
    copies(copied, 6 * 5);
  });

  it('eases a copy from the commit that made it, as a view not yet seen', () => {
    // As `animate.enter` does: a class that eases, given before a frame has drawn the rows.
    const css = '.row { opacity: 1; } .row.in { opacity: 0.5; transition: opacity 200ms; }';
    const copied = compare(css, (s) => {
      const list = s.add(s.engine.root, '');
      const made = [0, 1, 2, 3].map(() => s.add(list, 'row'));
      const since = s.engine.stats.commits;
      s.commit();
      for (const row of made) s.engine.setClasses(row, 'row in');
      s.engine.commitUnseen(since);
      s.commit();
    });
    copies(copied, 3);
  });

  it('copies nothing after an element asks for a layout of CSS as the commit makes it', () => {
    // Centred between its insets by its margins, in a style of its own: asked as it is merged.
    const centred = { position: 'absolute', left: 0, right: 0, marginLeft: 'auto', width: 50 };
    const copied = compare('.row { padding: 4px; }', (s) => {
      const list = s.add(s.engine.root, '');
      const made = [0, 1, 2, 3, 4].map(() => s.add(list, 'row'));
      s.engine.setProp(s.add(made[2]!, ''), 'style', { ...centred, marginRight: 'auto' });
      s.commit();
    });
    // The second row, made before it was asked.
    copies(copied, 1);
  });

  it('goes on copying rows between rows alike none, however many of those there are', () => {
    const copied = compare(LIST, (s) => {
      const list = s.add(s.engine.root, 'list');
      for (let at = 0; at < 30; at++) {
        s.add(list, `row lead-${at}`);
        s.add(list, 'row');
      }
      s.commit();
    });
    copies(copied, 29);
  });

  it('copies none of the rows of more kinds than are kept to copy from, by turns', () => {
    const copied = compare(LIST, (s) => {
      const list = s.add(s.engine.root, 'list');
      for (let at = 0; at < 15; at++) s.add(list, `row kind-${at % 5}`);
      s.commit();
    });
    copies(copied, 0);
  });

  it('asks no more of a list once enough of its rows in a row were alike none', () => {
    const copied = compare(LIST, (s) => {
      const list = s.add(s.engine.root, 'list');
      for (let at = 0; at < 17; at++) s.add(list, `row lead-${at}`);
      rows(s, list, 20);
      s.commit();
    });
    copies(copied, 0);
  });

  it('copies rows under an element whose props no text stands for, where a selector names one', () => {
    // What is matched is shared by a key written from each element's props down to it, and an
    // object in a prop a selector names has none: the rows are alike all the same.
    const css = '.row { padding: 4px; } [accessibilityState] { opacity: 0.9; }';
    const state = { busy: true };
    const copied = compare(css, (s) => {
      const list = s.add(s.engine.root, 'list');
      s.engine.setProp(list, 'accessibilityState', state);
      rows(s, list, 6);
      s.commit();
    });
    copies(copied, (6 - 2) * 5);
  });

  it('copies a row that takes a touch from one that does, and one that takes none from one like it', () => {
    // A view with no opacity that takes a touch is committed with the least there is to be sent one.
    const copied = compare('.row { opacity: 0; padding: 4px; }', (s) => {
      const list = s.add(s.engine.root, '');
      const made = [0, 1, 2, 3, 4, 5, 6, 7].map(() => s.add(list, 'row'));
      for (const at of [0, 1, 2, 5]) s.engine.setResponder(made[at]!, {});
      // The one prop taking a touch gives a view, given to the others too: all are given the same.
      for (const at of [3, 4, 6, 7]) s.engine.setProp(made[at]!, 'collapsable', false);
      s.commit();
    });
    // All but the first that takes a touch and the first that takes none.
    copies(copied, 6);
  });

  it('copies a row that asks to be told its view, and tells each its own', () => {
    // As a view that takes the keyboard's focus on iOS asks, to report it by its tag.
    const told = new Map<EngineNode, number[]>();
    let made: Row[] = [];
    const copied = compare(LIST, (s) => {
      told.clear();
      made = rows(s, s.add(s.engine.root, 'list'), 6);
      for (const { row } of made) {
        (row as { tagged?: (tag: number) => void }).tagged = (tag) => {
          told.set(row, [...(told.get(row) ?? []), tag]);
        };
      }
      s.commit();
    });
    copies(copied, (6 - 2) * 5);
    for (const { row } of made) assert.deepEqual(told.get(row), [row.committed!.tag]);
  });

  it('reads every field a node is made with, or writes it', () => {
    const fabric = createFakeFabric();
    const engine = new Engine(fabric, 1, { conditions: BASE });
    const made = Object.keys(engine.createElement('view'));
    assert.deepEqual(
      made.filter((name) => !(name in ALIKE_FIELDS)),
      [],
      'a field a node is made with that an alike copy neither compares nor writes',
    );
    assert.deepEqual(
      Object.keys(ALIKE_FIELDS).filter((name) => !made.includes(name)),
      [],
      'a field no node is made with',
    );
  });

  it(
    'copies nothing to an element that differs in a field it is compared by',
    { skip: alikeCheck },
    () => {
      const SAME = Object.keys(ALIKE_FIELDS).filter(
        (name) => ALIKE_FIELDS[name as keyof typeof ALIKE_FIELDS] === 'same',
      );
      assert.ok(SAME.length > 20);
      for (const name of SAME) {
        setAlikeCopies(true);
        const fabric = createFakeFabric();
        const globalStyles = compileCss(LIST, 'app.css') as StyleSheet;
        const engine = new Engine(fabric, 1, { globalStyles, conditions: BASE });
        const list = engine.createElement('view');
        engine.appendChild(engine.root, list);
        const made: EngineNode[] = [];
        for (let at = 0; at < 4; at++) {
          const row = engine.createElement('view');
          engine.setClasses(row, 'row');
          engine.appendChild(list, row);
          made.push(row);
        }
        // A value no node is made with, on the last row only.
        (made[3] as unknown as Record<string, unknown>)[name] = { unlike: true };
        alikeStats.copied = 0;
        try {
          engine.commit();
        } catch {
          // What the engine makes of the value is not what is asked here.
        }
        assert.equal(alikeStats.copied, 2, `${name}: a row unlike the others in it was copied`);
      }
    },
  );
});
