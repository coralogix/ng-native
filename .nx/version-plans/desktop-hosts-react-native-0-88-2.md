---
__default__: minor
---

Prebuilt desktop hosts are now built for React Native 0.88.2 in place of 0.88.1, and `@ng-native/template-desktop` and desktop-only apps from the generators get 0.88.2, so a desktop app still on `react-native` 0.88.1 builds its host from source until it moves to 0.88.2.

The CLI takes a prebuilt host only for the exact React Native version an app has, and a 0.88.2 host compiles in React Native 0.88.2's native changes, a fix to its runtime scheduler among them. To keep using a prebuilt host, run `npx expo install expo@~58.1.2`, then `npx expo install --fix`, which moves `react-native` to 0.88.2; an app that also runs on iOS then regenerates `ios/` with `npx expo prebuild -p ios --clean`. Until then, `ng-native-desktop` builds the macOS host from source, and a Linux host only on Linux of the architecture it is for.
