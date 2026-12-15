---
__default__: patch
---

`@ng-native/desktop`'s `prebuilt.json` now lists only the prebuilt hosts its own release builds, so an app on another React Native version, such as 0.88.1, builds its macOS or Linux host from this release's native sources instead of downloading a host an earlier release built.

0.34.0 still listed 0.33.0's hosts for React Native 0.88.1, so an app updated to 0.34.0 without moving to React Native 0.88.2 packaged and ran on 0.33.0's native host, without 0.34.0's macOS changes. Moving the app to React Native 0.88.2 (`npx expo install --fix`) keeps a prebuilt host. An app on React Native 0.88.0 or 0.88.1 can no longer package for Linux from a Mac, or for another architecture than the machine's, since no prebuilt Linux host is left for it: it needs React Native 0.88.2, which the error now suggests.
