---
__default__: patch
---

The platform puts a safe-area provider around each window's root wherever `react-native-safe-area-context` is installed, on iOS, Android, macOS and Linux, so an app no longer writes `<safe-area-provider>` there.

The template and Expo Go include the library. Every `<safe-area-view>` in the window's view tree then has a provider above it, and `SafeArea` and the `--safe-area-inset-*` custom properties are reported with no element in the app. A `<safe-area-provider>` an app already has at its root keeps working: it measures the same frame and reports nothing, so `SafeArea` has one reporter. A modal or a sheet still needs a provider of its own, with `[reportInsets]="false"`.

The `root-safe-area-provider` migration removes a root `<safe-area-provider>` that has no attributes; see [Updating an app](https://ng-native.com/guide/updating).

In a test, `new SafeArea()` needs an injection context, because the service now publishes the `--safe-area-inset-*` custom properties itself.
