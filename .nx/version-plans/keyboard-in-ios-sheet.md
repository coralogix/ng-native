---
__default__: patch
---

On iOS, a `<keyboard-dock>` without `provideKeyboardController()`, or a `<keyboard-avoiding-view>`, in a sheet as wide as the window now keeps clear of the keyboard, instead of leaving as much of its bottom behind the keyboard as the sheet starts down the screen. A chat composer in a form sheet sat with its bottom edge, and anything under it, behind the keyboard.

React Native measures a view in a presented sheet from the sheet's own top, while the keyboard's `screenY` counts from the top of the screen. Both now take the sheet's top off the keyboard's, as revealing a focused field in a sheet already did.
