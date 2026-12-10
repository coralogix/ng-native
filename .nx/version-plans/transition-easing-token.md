---
__default__: patch
---

A `transition` shorthand that takes its curve from a custom property, such as `transition: opacity 180ms var(--pop), transform 180ms var(--pop)`, now eases by the curve the property holds, where the build dropped the whole declaration with a warning and the change happened at once.

Each transition in the list has to write its duration and use the same custom property, with the same fallback, for its curve, after the name of the property it transitions where it has one. A list that uses different properties, or a property beside a written curve, is still dropped with a warning, as is a property that falls back to a time beside a written duration. A property set nowhere eases by `ease`, where Chrome runs no transition, and so does one that holds a time, where Chrome delays by it.

A curve set on an element, `[style.--pop]="'cubic-bezier(0.2, 0.8, 0.2, 1)'"` or a keyword such as `linear`, is now read by `transition-timing-function: var(--pop)` and by the shorthand; before, the transition eased by `ease` instead.

A curve token that falls back to a value that is not a curve, `transition-timing-function: var(--ease, steps(4))`, is now reported when the app builds. It still eases by the token where the token is set, and by `ease` where it is not, as before; in the shorthand it is dropped with a warning, as before.
