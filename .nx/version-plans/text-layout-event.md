---
__default__: patch
---

`(textLayout)` on a `<text>` that is not nested in another now fires on iOS, Android and macOS. The Linux host does not report a text's lines, so it still does not fire there.

React Native sends the event only to a view with an `onTextLayout` prop, which the engine now sets when something listens for it.
