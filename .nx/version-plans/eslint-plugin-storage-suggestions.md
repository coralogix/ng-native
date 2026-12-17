---
__default__: patch
---

`no-browser-apis` now suggests `Storage` from `@ng-native/expo/async-storage` for `localStorage`, and `database()` from `@ng-native/expo/database` for `indexedDB`, instead of the raw `expo-sqlite` modules.
