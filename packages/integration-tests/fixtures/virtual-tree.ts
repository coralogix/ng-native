import { Component, computed, signal, viewChild } from '@angular/core';
import {
  Text,
  View,
  VirtualList,
  VirtualListStickyLevel,
  flattenTree,
  type TreeRow,
} from '@ng-native/components';

export interface FileNode {
  readonly path: string;
  readonly children?: readonly FileNode[];
}

type Row = TreeRow<FileNode>;

/** Every row is 40 along the list. */
export const ROW = 40;

/**
 * A file tree on `<virtual-list>`: `flattenTree`'s rows, keyed by path, with each open folder
 * pinned at its depth until a row outside it, at its depth or further out, pushes it off.
 */
@Component({
  selector: 'x-virtual-tree',
  imports: [VirtualList, VirtualListStickyLevel, Text, View],
  template: `
    <virtual-list
      #list
      role="tree"
      [items]="rows()"
      [itemHeight]="row"
      [keyExtractor]="keyOf"
      [overscan]="1"
      [windowSize]="1"
      [velocityLead]="0"
      [virtualListStickyLevel]="levelOf"
      [virtualListStickyEnd]="endOf"
      [virtualListMaxStickyLevels]="3"
      [style]="fill"
    >
      @for (row of list.window(); track row.slot) {
        <view
          [style]="row.style"
          [nativeID]="row.item.key"
          role="treeitem"
          [aria-level]="row.item.depth + 1"
          [aria-posinset]="row.item.posInSet"
          [aria-setsize]="row.item.setSize"
          [aria-expanded]="row.item.expandable ? row.item.expanded : undefined"
          ><text>{{ row.item.item.path }}</text></view
        >
      }
    </virtual-list>
  `,
})
export class VirtualTree {
  readonly list = viewChild.required(VirtualList);
  readonly roots = signal<readonly FileNode[]>(files());
  readonly expanded = signal<ReadonlySet<string>>(new Set(['src', 'src/lib', 'assets']));
  readonly rows = computed(() =>
    flattenTree(this.roots(), {
      childrenOf: (node) => node.children,
      keyOf: (node) => node.path,
      expanded: this.expanded(),
    }),
  );
  readonly row = ROW;
  readonly fill = { flex: 1 };
  readonly keyOf = (row: Row) => row.rowKey;
  readonly levelOf = (row: Row) => (row.expanded ? row.depth : null);
  readonly endOf = (row: Row) => row.depth;
}

/**
 * `src`, holding `src/lib` with twenty files and then `src/README.md`; `docs`, holding two pages;
 * `package.json`; and `assets`, holding twenty images. With `src`, `src/lib` and `assets` open,
 * `src` is row 0, `src/lib` row 1, its files rows 2 to 21, the readme row 22, `docs` row 23,
 * `package.json` row 24, `assets` row 25 and its images rows 26 to 45.
 */
function files(): FileNode[] {
  const lib = Array.from({ length: 20 }, (_, i) => ({ path: `src/lib/file${i}.ts` }));
  const images = Array.from({ length: 20 }, (_, i) => ({ path: `assets/image${i}.png` }));
  return [
    {
      path: 'src',
      children: [{ path: 'src/lib', children: lib }, { path: 'src/README.md' }],
    },
    { path: 'docs', children: [{ path: 'docs/intro.md' }, { path: 'docs/lists.md' }] },
    { path: 'package.json' },
    { path: 'assets', children: images },
  ];
}
