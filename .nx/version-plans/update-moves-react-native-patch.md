---
__default__: patch
---

Updating an app with `npx @ng-native/migrate`, `ng update @ng-native/schematics` or `nx migrate @ng-native/nx` now moves an exact `react-native` or `react` on an older patch of the minor a new app gets to that patch, so `npx expo install --check` passes after an update to a release whose templates moved to a new patch.

The `sync-app-versions` migration does it in each `package.json` that lists an `@ng-native/*` package and an `expo` range that overlaps a new app's (`~58.1.0`), and for an app with an `ios/` folder it prints a note to run `npx expo prebuild -p ios --clean`. An app on an older Expo release, a version on another minor (another Expo SDK), a newer patch and a range are left as they are.
