---
__default__: patch
---

On macOS, `clip-path` shapes and gradient masks in an app's own component CSS now cut the view, its border and its children, where both were dropped with a warning on every OS before.

`clip-path` takes `circle()`, `ellipse()`, `inset()` with `round`, `polygon()` and `none`, against the border box, with lengths, percentages and `calc()` of the two settled as Chrome settles them. `mask-image` takes `linear-gradient()` and `radial-gradient()` layers with `mask-size`, `mask-position`, `mask-repeat` and the `mask` shorthand, a size or a position also `calc()` of a length and a percentage, their alpha added up in the border box. The desktop host draws them as the view's layer mask. A sheet built for iOS, Android or Linux still drops both with a warning, which now says they are drawn on macOS alone; a `url()`, a `path()`, another reference box, `mask-composite` other than `add`, a luminance mask and a token are dropped with a warning on macOS too.

A `radial-gradient()` centred by `calc()` from an end, `at calc(100% - 12px) 50%`, in `background-image` or a mask, is now drawn there on every OS, where it was dropped with a warning.

On the desktop hosts, macOS and Linux, a `background-position` from the right or the bottom, `right 10px bottom 10px` or `right bottom`, now places the image there, where it was placed at the top left.

A `radial-gradient()` with a circle's radius written out, `radial-gradient(circle 9px, ...)`, in `background-image` or a mask, is now drawn with that radius on every OS, where it was drawn to the farthest corner.
