---
__default__: patch
---

On iOS before 26, a screen presented as a `modal`, `formSheet` or `pageSheet` now gets the system background when its page paints none, instead of being transparent.

iOS 26 draws a sheet's surface itself, behind the screen, so a page written for it can leave its background unset. Earlier versions of iOS draw nothing there, and the screen under the sheet showed through its content. A background the page gives itself, from its stylesheet or a host binding, still wins. Android and iOS 26 and later are unchanged.
