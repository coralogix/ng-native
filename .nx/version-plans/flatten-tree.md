---
__default__: patch
---

`flattenTree` is exported from `@ng-native/components`, so a tree can be shown on `<virtual-list>`: its visible nodes bound to `items`, depth first, each with its depth, its place among its siblings and whether it is expanded, for a `treeitem`'s `aria-level`, `aria-posinset`, `aria-setsize` and `aria-expanded`. iOS and Android read only the expanded state. A node that is its own descendant is a leaf where it repeats, so a press on it there in `<tree-list>` closes nothing. Each row has a `rowKey` for `keyExtractor`, the node's key except where it repeats, so the repeat and the folder it repeats are two rows with two keys.
