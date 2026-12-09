import { Component, signal, viewChild } from '@angular/core';
import { Text, TreeItem, TreeList, type TreeRow } from '@ng-native/components';

export interface FileNode {
  readonly path: string;
  readonly children?: readonly FileNode[];
}

/** Every row is 40 along the list. */
export const ROW = 40;

/**
 * A file tree in `<tree-list>`, its open folders two-way bound, and each press recorded.
 */
@Component({
  selector: 'x-tree-list',
  imports: [TreeList, TreeItem, Text],
  template: `
    <tree-list
      [roots]="roots()"
      [childrenOf]="childrenOf"
      [keyOf]="pathOf"
      [(expanded)]="open"
      [itemHeight]="row"
      [stickyLevels]="stickyLevels()"
      [overscan]="1"
      [windowSize]="1"
      [velocityLead]="0"
      [style]="fill"
      (itemPress)="pressed.push($event)"
    >
      <ng-template treeItem let-node let-row="row">
        <text [nativeID]="'label ' + node.path">{{ row.depth }} {{ node.path }}</text>
      </ng-template>
    </tree-list>
  `,
})
export class TreeListFixture {
  readonly tree = viewChild.required(TreeList);
  readonly roots = signal<readonly FileNode[]>(files());
  readonly open = signal<ReadonlySet<string>>(new Set(['src', 'src/lib']));
  readonly stickyLevels = signal(0);
  readonly pressed: TreeRow<FileNode>[] = [];
  readonly row = ROW;
  readonly fill = { flex: 1 };
  readonly childrenOf = (node: FileNode) => node.children;
  readonly pathOf = (node: FileNode) => node.path;
}

/**
 * `src`, holding `src/lib` with twenty files and then `src/README.md`; `docs`, holding two pages;
 * and `package.json`. With `src` and `src/lib` open, `src` is row 0, `src/lib` row 1, its files
 * rows 2 to 21, the readme row 22, `docs` row 23 and `package.json` row 24.
 */
function files(): FileNode[] {
  const lib = Array.from({ length: 20 }, (_, i) => ({ path: `src/lib/file${i}.ts` }));
  return [
    { path: 'src', children: [{ path: 'src/lib', children: lib }, { path: 'src/README.md' }] },
    { path: 'docs', children: [{ path: 'docs/intro.md' }, { path: 'docs/lists.md' }] },
    { path: 'package.json' },
  ];
}
