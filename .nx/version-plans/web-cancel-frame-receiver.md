---
__default__: patch
---

On the web, destroying an app that has a frame pending no longer throws "Illegal invocation".

The engine kept the browser's `cancelAnimationFrame` and called it as a method of its own, and a browser refuses that call on anything but the window. Unmounting an app, a hot reload, and rerunning a lesson's preview on the documentation site all hit it. iOS and Android were not affected, since Hermes's `cancelAnimationFrame` accepts any receiver.
