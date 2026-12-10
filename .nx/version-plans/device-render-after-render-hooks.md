---
__default__: patch
---

A component rendered by `render()` from `@ng-native/testing/device` runs its `afterNextRender` and `afterEveryRender` hooks, so an element with `animate.leave` leaves the tree and `animate.enter` adds and removes its class, as in the app.

Each render has a root injector of its own, which made it an after-render queue of its own that the host app's change detection never ran. Apps started with `mount` were not affected.
