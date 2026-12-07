---
__default__: patch
---

On macOS, long lists change faster: clearing 1,000 rows of a view and two texts takes about 60 ms instead of 100, removing one row 17 ms instead of 72, swapping two rows 15 ms instead of 21, and replacing them all about 10% less time.

A view that draws a background, a border or a shadow, or has a test ID, now holds its children on macOS, where before they were mounted beside it in its parent. AppKit takes longer to remove a view the more siblings it has, and a list of 1,000 such rows was one parent of 3,000 views.

What draws stays the same. A view with a `z-index` inside such a view, or a positioned one inside a view that is not positioned, still draws past that view's later siblings, because a view with one inside it is mounted as before. Linux is unchanged.

A view on macOS is also drawn again only when its size or its look changes, not each time it moves, so the rows below a removed one are not redrawn, and a plain view whose layer draws its background, corners and border has no bitmap behind it.

A click on a child drawn past the edge of its parent, where the parent lets its content overflow, now focuses that child on macOS. Before, AppKit only looked for the clicked view inside each parent's frame, so a focusable child that overflowed a view with a role, a label or now a background took no focus.
