---
__default__: patch
---

On macOS and Linux, `app-region: drag` in CSS makes an app-drawn header move its window, as in Electron, and a double-click on it does what double-clicking the system's title bar does.

A primary press anywhere in a drag region moves the window. A double-click zooms, minimises or does nothing as the user chose in macOS's System Settings, and on Linux follows `gtk-titlebar-double-click` (maximise or restore, or minimise). A pressable, a native control or a text input inside the region keeps its own presses, and `app-region: no-drag` takes any other element back out. iOS and Android ignore it; any other value is dropped with a warning.
