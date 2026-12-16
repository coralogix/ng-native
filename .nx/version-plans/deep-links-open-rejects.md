---
__default__: patch
---

`DeepLinks.open()` returns a promise that rejects when the url does not open, so an app can tell a person a link went nowhere.

It rejects when React Native's `Linking.openURL` does: on iOS and Android when no installed app handles the url, and in the macOS and Linux desktop hosts when the system will not open it or the url is one the host never hands on, such as `file:`. Before, the failure was dropped and `open()` returned nothing. A caller that ignores the promise gets no unhandled rejection. Off a device the promise resolves. `deepLinkSource().open()` returns the same promise, and a `DeepLinkSource`'s `open` may return a promise or nothing.
