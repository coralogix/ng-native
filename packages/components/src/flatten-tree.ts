/** One visible node of a tree, flattened for `<virtual-list>`'s `items`. */
export interface TreeRow<T> {
  readonly item: T;
  /** The node's key, as `keyOf` gives it: what `expanded` holds. */
  readonly key: string;
  /**
   * The row's own key, for `keyExtractor`: the node's key, but where a node repeats inside itself,
   * one made from the keys of the folders it is in, so the repeat and the folder it repeats are
   * two rows with two keys.
   */
  readonly rowKey: string;
  /** 0 for a root. `aria-level` is one more. */
  readonly depth: number;
  /** The row's place among its siblings, from 1, for `aria-posinset`. */
  readonly posInSet: number;
  /** How many siblings the row has, itself included, for `aria-setsize`. */
  readonly setSize: number;
  /**
   * Whether `childrenOf` gave the node children to show, even none: a folder, empty or not. Not
   * where a node repeats inside itself, as it can be opened only where it first appears.
   */
  readonly expandable: boolean;
  /** Whether the node's children follow it. Only an expandable node is expanded. */
  readonly expanded: boolean;
  readonly parentKey: string | null;
}

export interface FlattenTreeOptions<T> {
  /** A node's children, or null or undefined for a leaf. An empty array is a folder with nothing in it. */
  readonly childrenOf: (item: T) => readonly T[] | null | undefined;
  /** A node's key, unique in the tree: two nodes with one key are two rows with one key. */
  readonly keyOf: (item: T) => string;
  /** The keys of the nodes whose children are shown. */
  readonly expanded: ReadonlySet<string>;
}

/**
 * Flatten a tree into the rows a `<virtual-list>` shows: each node, then its children when its key
 * is in `expanded`, depth first. A collapsed node's subtree is left out, so the list holds only
 * the rows that can be seen. A node that is its own descendant is a leaf where it repeats.
 *
 * The rows are new objects each time, so bind `keyExtractor` to `row.rowKey` for a row to keep its
 * measured height and its slot across an expand or a collapse.
 */
export function flattenTree<T>(
  roots: readonly T[],
  { childrenOf, keyOf, expanded }: FlattenTreeOptions<T>,
): TreeRow<T>[] {
  const rows: TreeRow<T>[] = [];
  // Walked with a stack of its own rather than by recursion: a deep enough tree would otherwise
  // run past the engine's call stack, and Hermes' is shallower than V8's.
  const stack: Level<T>[] = [{ siblings: roots, next: 0, depth: 0, parentKey: null }];
  // The keys of the open nodes the walk is inside, so a node that is its own descendant is not
  // opened again inside itself.
  const path = new Set<string>();
  while (stack.length > 0) {
    const level = stack.at(-1)!;
    if (level.next === level.siblings.length) {
      stack.pop();
      if (level.parentKey !== null) path.delete(level.parentKey);
      continue;
    }
    const index = level.next++;
    const item = level.siblings[index]!;
    const key = keyOf(item);
    const children = childrenOf(item);
    // A node repeated inside itself shares its key with the open ancestor, so opening it there
    // would close that ancestor instead: it is a leaf where it repeats.
    const repeated = path.has(key);
    const expandable = children != null && !repeated;
    const open = expandable && expanded.has(key);
    rows.push({
      item,
      key,
      // JSON keeps apart two paths that a separator could join into one string.
      rowKey: repeated ? JSON.stringify([...path, key]) : key,
      depth: level.depth,
      posInSet: index + 1,
      setSize: level.siblings.length,
      expandable,
      expanded: open,
      parentKey: level.parentKey,
    });
    if (open) {
      stack.push({ siblings: children, next: 0, depth: level.depth + 1, parentKey: key });
      path.add(key);
    }
  }
  return rows;
}

/** One set of siblings being walked: the next to visit, and where they are in the tree. */
interface Level<T> {
  readonly siblings: readonly T[];
  next: number;
  readonly depth: number;
  readonly parentKey: string | null;
}
