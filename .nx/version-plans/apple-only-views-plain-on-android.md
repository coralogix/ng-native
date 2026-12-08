---
__default__: patch
---

`<expo-glass>`, `<expo-glass-container>`, `<expo-symbol>`, `<apple-sign-in-button>`, `<expo-live-photo>`, `<date-time-picker>` and `<segmented-control>` are now plain views on Android instead of ending the app when a screen that uses them opens.

Each library has a native view on iOS and none on Android, where React Native throws `Can't find ViewManager` on the main thread for a view it has no manager for. The views are unchanged on iOS, macOS and Linux. A view an app registers itself with `registerExpoView` for a module that has no Android view can name that by giving `viewName` as `{ android: null }`.
