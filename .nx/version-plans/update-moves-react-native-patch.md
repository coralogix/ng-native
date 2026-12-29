---
__default__: patch
---

Updating an app with `npx @ng-native/migrate`, `ng update @ng-native/schematics` or `nx migrate @ng-native/nx` now moves an exact `react-native`, `react` or `react-dom` on an older patch of the minor a new app gets to that patch, and raises an `expo` range below `~58.1.2`, the first Expo that bundles React Native 0.88.2, so `npx expo install --check` expects the `react-native` the app has after an update to a release whose templates moved to a new patch. Run `npx expo install --fix` after it for any other Expo package on an older patch. New apps get `expo` `~58.1.2`.

The `sync-app-versions` migration does it in each `package.json` that lists an `@ng-native/*` package and an `expo` on a new app's Expo SDK: a range that overlaps a new app's, or an exact version of the same minor. An override of the old version in `overrides`, `pnpm.overrides` or `resolutions` moves too, and one of another version keeps the package where it is. For an app with an `ios/Podfile` it prints a note to run `npx expo prebuild -p ios --clean`. An app on an older Expo SDK, a version on another minor (another Expo SDK), a newer patch and a range are left as they are.
