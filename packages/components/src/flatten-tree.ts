/** One visible node of a tree, flattened for `<virtual-list>`'s `items`. */
export interface TreeRow<T> {
  readonly item: T;
  readonly key: string;
  /** 0 for a root. `aria-level` is one more. */
  readonly depth: number;
  /** The row's place among its siblings, from 1, for `aria-posinset`. */
  readonly posInSet: number;
  /** How many siblings the row has, itself included, for `aria-setsize`. */
  readonly setSize: number;
  /** Whether `childrenOf` gave the node children to show, even none: a folder, empty or not. */
  readonly expandable: boolean;
  /** Whether the node's children follow it. Only an expandable node is expanded. */
  readonly expanded: boolean;
  readonly parentKey: string | null;
}

export interface FlattenTreeOptions<T> {
  /** A node's children, or null or undefined for a leaf. An empty array is a folder with nothing in it. */
  readonly childrenOf: (item: T) => readonly T[] | null | undefined;
  readonly keyOf: (item: T) => string;
  /** The keys of the nodes whose children are shown. */
  readonly expanded: ReadonlySet<string>;
}

/**
 * Flatten a tree into the rows a `<virtual-list>` shows: each node, then its children when its key
 * is in `expanded`, depth first. A collapsed node's subtree is left out, so the list holds only
 * the rows that can be seen.
 *
 * The rows are new objects each time, so bind `keyExtractor` to `row.key` for a row to keep its
 * measured height and its slot across an expand or a collapse.
 */
export function flattenTree<T>(
  roots: readonly T[],
  { childrenOf, keyOf, expanded }: FlattenTreeOptions<T>,
): TreeRow<T>[] {
  const rows: TreeRow<T>[] = [];
  const visit = (siblings: readonly T[], depth: number, parentKey: string | null) => {
    siblings.forEach((item, index) => {
      const key = keyOf(item);
      const children = childrenOf(item);
      const expandable = children != null;
      const open = expandable && expanded.has(key);
      rows.push({
        item,
        key,
        depth,
        posInSet: index + 1,
        setSize: siblings.length,
        expandable,
        expanded: open,
        parentKey,
      });
      if (open) visit(children, depth + 1, key);
    });
  };
  visit(roots, 0, null);
  return rows;
}
