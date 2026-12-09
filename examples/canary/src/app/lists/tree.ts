import { Component, signal } from '@angular/core';
import { Pressable, Text, TreeItem, TreeList, View, type TreeRow } from '@ng-native/components';
import { NativeHeader } from '@ng-native/router';

interface FileNode {
  readonly path: string;
  readonly name: string;
  readonly children?: readonly FileNode[];
}

/**
 * A project's files in `<tree-list>`: folders open and close on a press, open folders pin at the
 * top three levels while their contents scroll, and a press on a file selects it.
 */
@Component({
  selector: 'x-tree',
  imports: [NativeHeader, Pressable, Text, TreeItem, TreeList, View],
  template: `
    <native-header title="Tree" />
    <view class="screen grow">
      <view class="bar">
        <pressable class="chip" accessibilityRole="button" (press)="open.set(folders)">
          <text class="chip-label">Open all</text>
        </pressable>
        <pressable class="chip" accessibilityRole="button" (press)="open.set(none)">
          <text class="chip-label">Close all</text>
        </pressable>
        <text class="selected" numberOfLines="1">{{ selected() ?? 'No file selected' }}</text>
      </view>
      <tree-list
        class="grow"
        [roots]="roots"
        [childrenOf]="childrenOf"
        [keyOf]="pathOf"
        [(expanded)]="open"
        [itemHeight]="36"
        [stickyLevels]="3"
        (itemPress)="pick($event)"
      >
        <ng-template treeItem let-node let-row="row">
          <view
            class="row"
            [class.folder]="row.expandable"
            [style.paddingLeft]="12 + row.depth * 16"
          >
            <text class="disclosure">{{ row.expandable ? (row.expanded ? '▾' : '▸') : '' }}</text>
            <text class="name" [class.current-name]="node.path === selected()">{{
              node.name
            }}</text>
          </view>
        </ng-template>
      </tree-list>
    </view>
  `,
  styles: `
    .grow {
      flex: 1;
    }
    .bar {
      flex-direction: row;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
    }
    .chip {
      padding: 6px 12px;
      border-radius: 14px;
      background-color: var(--card);
    }
    .chip-label {
      color: var(--accent);
      font-size: 13px;
      font-weight: 600;
    }
    .selected {
      flex: 1;
      color: var(--text-muted);
      font-size: 12px;
    }
    .row {
      flex: 1;
      flex-direction: row;
      align-items: center;
      background-color: var(--background);
    }
    .folder {
      background-color: var(--card);
    }
    .disclosure {
      width: 16px;
      color: var(--text-muted);
      font-size: 13px;
    }
    .name {
      color: var(--text-strong);
      font-size: 15px;
    }
    .current-name {
      color: var(--accent);
      font-weight: 600;
    }
  `,
})
export class TreePage {
  protected readonly roots = project();
  protected readonly folders: ReadonlySet<string> = new Set(folderPaths(this.roots));
  protected readonly none: ReadonlySet<string> = new Set();
  protected readonly open = signal<ReadonlySet<string>>(new Set(['packages']));
  protected readonly selected = signal<string | null>(null);
  protected readonly childrenOf = (node: FileNode) => node.children;
  protected readonly pathOf = (node: FileNode) => node.path;

  protected pick(row: TreeRow<FileNode>): void {
    if (!row.expandable) this.selected.set(row.key);
  }
}

/** A monorepo's worth of files: packages of folders of files, deep enough for three levels to pin. */
function project(): FileNode[] {
  const file = (dir: string, name: string): FileNode => ({ path: `${dir}/${name}`, name });
  const folder = (dir: string, name: string, children: (path: string) => FileNode[]): FileNode => {
    const path = dir ? `${dir}/${name}` : name;
    return { path, name, children: children(path) };
  };
  const sources = (dir: string) =>
    Array.from({ length: 12 }, (_, i) => file(dir, `module-${i + 1}.ts`));
  const pkg = (name: string) => (dir: string) => [
    folder(dir, 'src', (src) => [
      folder(src, 'lib', sources),
      folder(src, 'testing', (testing) => [file(testing, 'fakes.ts'), file(testing, 'index.ts')]),
      file(src, 'index.ts'),
    ]),
    file(dir, 'package.json'),
    file(dir, `README.md`),
  ];
  const packages = ['components', 'router', 'fabric', 'testing', 'desktop', 'web'];
  return [
    folder('', 'packages', (dir) => packages.map((name) => folder(dir, name, pkg(name)))),
    folder('', 'docs', (dir) => [file(dir, 'lists.md'), file(dir, 'navigation.md')]),
    { path: 'package.json', name: 'package.json' },
    { path: 'README.md', name: 'README.md' },
  ];
}

function folderPaths(nodes: readonly FileNode[]): string[] {
  return nodes.flatMap((node) => (node.children ? [node.path, ...folderPaths(node.children)] : []));
}
