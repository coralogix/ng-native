---
__default__: patch
---

`<tree-list>` is a new component in `@ng-native/components`: a tree, windowed on `<virtual-list>`, drawn from a `treeItem` template. Its list is a `tree` and each row a `treeitem` with its level, place among its siblings and expanded state (iOS and Android read the expanded state only); a press opens or closes a folder through `[(expanded)]`, `(itemPress)` reports every press, and `stickyLevels` pins open folders while their contents scroll.

`<virtual-list>` gets `isPinned(index)` and `stickyInset(index)`, for scrolling a pinned row back to where it was held.
