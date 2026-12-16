---
__default__: patch
---

In a test that runs inside the app, `afterEveryRender` and `afterNextRender` in a component that `render()` from `@ng-native/testing/device` draws now run after each change detection, as they do in the app. A view attached to the render's `ApplicationRef`, such as the layer `Overlays` draws in, is among them.

Before, each render's hooks were registered with a manager that nothing ran, so a tooltip in a test stayed open after its trigger was hidden, though in the app it closed.
