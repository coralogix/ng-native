---
__default__: patch
---

`flattenTree` is exported from `@ng-native/components`, so a tree can be shown on `<virtual-list>`: its visible nodes bound to `items`, depth first, each with its depth, its place among its siblings and whether it is expanded, for a `treeitem`'s `aria-level`, `aria-posinset`, `aria-setsize` and `aria-expanded`. iOS and Android read only the expanded state.
