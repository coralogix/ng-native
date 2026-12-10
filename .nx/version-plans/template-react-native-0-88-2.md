---
__default__: patch
---

New apps from `@ng-native/template`, `ng add @ng-native/schematics` and `@ng-native/nx`'s `application` generator now get `react-native` 0.88.2, the version `expo@58.1.2` expects, so `npx expo install --check` no longer reports `react-native@0.88.1 - expected version: 0.88.2` on a new app.

An existing app on `react-native` 0.88.1 that installs `expo@58.1.2` gets the same report: run `npx expo install --fix`, then regenerate `ios/` with `npx expo prebuild -p ios --clean`. The generators keep a workspace's own `react-native` 0.88.x without a warning.
