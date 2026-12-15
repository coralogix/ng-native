---
"@ng-native/device": patch
"@ng-native/desktop": patch
---

`GlobalShortcuts` from `@ng-native/device` takes a system-wide shortcut on macOS, one that reaches the app while another app is in front.

`register('mod+alt+ArrowRight', action)` answers the function that gives it back, or `null` when macOS refuses the chord. Each is a Carbon hot key, which needs no Accessibility permission. On Linux, iOS, Android and the web host `GlobalShortcuts.available()` is `false` and `register` answers `null`.
