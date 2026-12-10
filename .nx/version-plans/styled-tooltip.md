---
__default__: patch
---

`@ng-native/components` adds `tooltipTrigger` and `<tooltip-outlet>`, a tooltip the app draws with its own template and CSS, opened after a delay on hover and at once on keyboard focus, and placed on a chosen side of the element with a flip when that side leaves the window.

The outlet goes once, last in the app's root, with the bubble as its template; `let-side` gives the side the bubble settled on, and `let-arrow` how far the element's centre is from the bubble's, for an arrow that still points at the element when the bubble is kept inside the window. `openDelay` (500ms) and `skipDelay` (300ms) set how long a pointer rests before one opens and how soon after one closes the next opens with no delay. A finger opens none, and keyboard focus opens one on macOS and Linux only. The text becomes the element's accessibility hint. The `tooltip` prop, the system's own tooltip, is unchanged.
