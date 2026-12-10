---
__default__: patch
---

On macOS, `screenshot()`, `toMatchScreenshot()`, `toHaveColorAt()` and `colorsAt()` in device tests, and a printed window, now show a view's `box-shadow`, inset shadows included, which they left out before.

The desktop host draws a window for a capture without asking for screen recording permission, through Core Animation's software renderer, which leaves layer shadows out. Each box shadow is now drawn into the picture in its place for the capture, so a reference screenshot of a view with a shadow changes once and then matches what the window shows. A view's `filter` and `mix-blend-mode` are still left out of a capture on macOS. The Linux host has no screenshots yet.
