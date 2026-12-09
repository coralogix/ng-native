---
__default__: patch
---

`<virtual-list>` takes `[virtualListStickyEnd]` beside `[virtualListStickyLevel]`: the level a row that does not pin closes, so it pushes off the pinned rows at that level or deeper. In a tree, an open folder pinned at its depth is now let go by the file or closed folder after its contents, instead of staying over them until the next open folder.
