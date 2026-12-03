---
"@ng-native/desktop": patch
---

On macOS a view with `overflow: hidden` clips what its AppKit subviews draw as well as its layers, so a native view from app code, such as a terminal, no longer draws over the views beside it.
