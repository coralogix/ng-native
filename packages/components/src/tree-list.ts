import {
  Component,
  Directive,
  TemplateRef,
  computed,
  contentChild,
  inject,
  input,
  model,
  viewChild,
  output,
} from '@angular/core';
import { flattenTree, type TreeRow } from './flatten-tree.ts';
import { Pressable } from './pressable.ts';
import { TemplateSlot } from './template-slot.ts';
import { numberOr } from './transforms.ts';
import {
  VirtualList,
  VirtualListRow,
  type VirtualItemHeight,
  type VirtualListPadding,
} from './virtual-list.ts';
import { VirtualListStickyLevel } from './virtual-list-sticky-level.ts';

/** What a `treeItem` template is given: the node, and its row with its depth and state. */
export interface TreeItemContext<T> {
  readonly $implicit: T;
  readonly row: TreeRow<T>;
}

/** `<ng-template treeItem let-node let-row="row">`: what a row of `<tree-list>` shows. */
@Directive({ selector: 'ng-template[treeItem]' })
export class TreeItem<T> {
  readonly template = inject<TemplateRef<TreeItemContext<T>>>(TemplateRef);

  static ngTemplateContextGuard<T>(
    _directive: TreeItem<T>,
    context: unknown,
  ): context is TreeItemContext<T> {
    return true;
  }
}

/**
 * A tree, windowed: `flattenTree`'s rows on a `<virtual-list>`, each a `treeitem` a press opens
 * or closes.
 *
 * ```html
 * <tree-list [roots]="files()" [childrenOf]="childrenOf" [keyOf]="pathOf" [(expanded)]="open">
 *   <ng-template treeItem let-node let-row="row">
 *     <text [style.paddingLeft]="row.depth * 16">{{ node.name }}</text>
 *   </ng-template>
 * </tree-list>
 * ```
 *
 * The list is a `tree`, and each row a `treeitem` with its level, its place among its siblings and,
 * for a folder, whether it is expanded, so the template draws only what the row shows. A press on
 * a folder opens or closes it, through `expanded`, and every press is told by `(itemPress)`.
 *
 * `stickyLevels` pins that many levels of open folders, a folder at the leading edge and its open
 * subfolders under it, each let go by the first row after its contents, as `[virtualListStickyEnd]`
 * does. Rows are `itemHeight` tall when it is given, and size themselves from
 * `estimatedItemHeight` when it is not.
 */
@Component({
  selector: 'tree-list',
  exportAs: 'treeList',
  imports: [Pressable, TemplateSlot, VirtualList, VirtualListRow, VirtualListStickyLevel],
  template: `
    <virtual-list
      #list
      role="tree"
      [items]="rows()"
      [itemHeight]="itemHeight()"
      [estimatedItemHeight]="estimatedItemHeight()"
      [keyExtractor]="keyOfRow"
      [overscan]="overscan()"
      [windowSize]="windowSize()"
      [velocityLead]="velocityLead()"
      [contentPadding]="contentPadding()"
      [virtualListStickyLevel]="levelOf"
      [virtualListStickyEnd]="endOf"
      [virtualListMaxStickyLevels]="stickyLevels()"
      [style]="fill"
    >
      @for (row of list.window(); track row.slot) {
        <pressable
          [virtualListRow]="row"
          [nativeID]="row.item.key"
          role="treeitem"
          [aria-level]="row.item.depth + 1"
          [aria-posinset]="row.item.posInSet"
          [aria-setsize]="row.item.setSize"
          [aria-expanded]="row.item.expandable ? row.item.expanded : undefined"
          [focusable]="row.parked ? false : undefined"
          (press)="press(row.item, row.index)"
        >
          @if (item(); as item) {
            <ng-container
              [templateSlot]="item.template"
              [templateSlotContext]="{ $implicit: row.item.item, row: row.item }"
            />
          }
        </pressable>
      }
    </virtual-list>
  `,
})
export class TreeList<T> {
  readonly roots = input.required<readonly T[]>();
  /** A node's children, or null or undefined for a leaf. An empty array is an empty folder. */
  readonly childrenOf = input.required<(node: T) => readonly T[] | null | undefined>();
  /** A node's key, unique in the tree: what `expanded` holds, and what carries a row's slot. */
  readonly keyOf = input.required<(node: T) => string>();
  /** The keys of the open folders. */
  readonly expanded = model<ReadonlySet<string>>(new Set());
  /** A row's height, fixed. Without it, rows size themselves. See `<virtual-list>`. */
  readonly itemHeight = input<VirtualItemHeight<TreeRow<T>>>();
  /** What a row that sizes itself counts as until it is measured. See `<virtual-list>`. */
  readonly estimatedItemHeight = input<VirtualItemHeight<TreeRow<T>>>(44);
  /** How many levels of open folders pin at the leading edge, from the roots. None by default. */
  readonly stickyLevels = input(0, { transform: numberOr(0) });
  readonly overscan = input(4, { transform: numberOr(4) });
  /** How many viewports of rows to render at most. See `<virtual-list>`. */
  readonly windowSize = input(5, { transform: numberOr(5) });
  /** How far past the viewport a fast scroll renders. See `<virtual-list>`. */
  readonly velocityLead = input(500, { transform: numberOr(500) });
  /** Space around the rows, inside the scrolling content. See `<virtual-list>`. */
  readonly contentPadding = input<VirtualListPadding>(0);

  /** A row was pressed: the row as it was, emitted after a folder's has opened or closed it. */
  readonly itemPress = output<TreeRow<T>>();

  protected readonly item = contentChild<TreeItem<T>>(TreeItem);
  private readonly list = viewChild.required<VirtualList<TreeRow<T>>>('list');

  protected readonly fill = { flex: 1 };

  protected readonly rows = computed(() =>
    flattenTree(this.roots(), {
      childrenOf: this.childrenOf(),
      keyOf: this.keyOf(),
      expanded: this.expanded(),
    }),
  );

  protected readonly keyOfRow = (row: TreeRow<T>) => row.rowKey;
  // A folder is a sticky row open or closed, so opening or closing it keeps its view: a row that
  // starts or stops being sticky takes a new one, and focus would be left on the old. A closed
  // folder holds nowhere, as the row after it is at its depth or further out and pushes it off.
  protected readonly levelOf = (row: TreeRow<T>) => (row.expandable ? row.depth : null);
  protected readonly endOf = (row: TreeRow<T>) => row.depth;

  /**
   * Put a key in `expanded`, or take it out. A folder's opens or closes it; any other key is held
   * all the same and shows nothing, so a node given children later opens already open.
   */
  toggle(key: string): void {
    this.expanded.update((keys) => {
      const next = new Set(keys);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  protected press(row: TreeRow<T>, index: number): void {
    const list = this.list();
    // A folder closed while pinned loses the contents the list had scrolled through, so the list
    // brings it back to where it was pinned rather than hold an offset now past it.
    const reveal = row.expanded && list.isPinned(index);
    if (row.expandable) this.toggle(row.key);
    if (reveal) list.scrollToIndex({ index, animated: false, viewOffset: list.stickyInset(index) });
    this.itemPress.emit(row);
  }
}
