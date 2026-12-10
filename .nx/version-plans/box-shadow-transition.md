---
__default__: patch
---

A `box-shadow` list now eases in a `transition` and between `@keyframes` frames instead of changing at once, so `transition: box-shadow 150ms ease` fades a focus ring in.

Each shadow's offsets, blur, spread and color ease on their own, and the shorter of two lists is made up with transparent shadows of nothing, so a ring eases in from `none` or from a view with no shadow, as in Chrome. A pair of shadows where one is `inset` and the other is not still changes at once. A shadow is eased from JavaScript, a commit on every frame, on every host.
