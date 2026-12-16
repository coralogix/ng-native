---
__default__: minor
---

`DeepLinks.open(url)` now returns a promise that rejects with the platform's error when the url does not open, as when no app on the device handles its scheme or the url is malformed, so an app can tell the person the link did not open. It resolves once the platform has taken the url. Before, a url that did not open failed silently.

What breaks:

- A call that neither awaits nor catches `open()` now leaves an unhandled rejection for a url that does not open. Await it in a `try`, or write `void links.open(url).catch(() => {})` to keep ignoring the failure.
- `DeepLinkSource.open()` now returns `Promise<void>`. A source of your own, such as a test's fake, returns a promise: `open: () => Promise.resolve()`. `deepLinkSource().open()` rejects as `DeepLinks.open()` does, and `fakeDeepLinks()` from `@ng-native/testing` resolves.

A `<markdown>` link and `window.location.assign()` from `@ng-native/web-compat` still open nothing, silently, for a url nothing opens.
