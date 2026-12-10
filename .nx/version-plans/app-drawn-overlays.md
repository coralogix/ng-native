---
__default__: patch
---

`@ng-native/components` adds `<overlay-outlet>`, `tooltipTrigger` and `popoverTrigger`, a tooltip and a popover the app draws with its own templates and CSS, and `placeFloating`, the placement they use, with Floating UI's and Radix's options.

The outlet goes once, last in the app's root, with the tooltips' look as its template; a popover brings its own `<ng-template>`. Each overlay is placed on a side and an alignment of its element with `sideOffset`, `alignOffset`, a flip (`fallbackPlacements`, `fallbackAxisSideDirection`, `fallbackStrategy`, `flipAlignment`) and a shift that keep it inside the window less its safe area and `collisionPadding`, and is placed again while open when its size, the window or the element changes. Its template gets `side`, `align`, `arrow` (with `arrowPadding` and `arrowSize`), `availableWidth` and `availableHeight`.

A tooltip opens after `openDelay` (500ms) on hover or the element's `tooltipOpenDelay`, at once on keyboard focus on macOS and Linux, and at once within `skipDelay` (300ms) of another closing; it stays for `closeDelay` (100ms) and while the pointer is on it unless `tooltipDisableHoverableContent` is set, and closes on Escape, blur, a press and a scroll. A finger opens none. `tooltipDisabled` turns it off, and `tooltipData` reaches the template as `let-data`. The text is the element's accessibility hint.

A popover on a `<pressable>` toggles on a press and closes on a press outside it, Escape and `close()`. It is a dialog to a screen reader, its trigger says whether it is expanded, a text field in it gets the keyboard, and on iOS and Android the screen reader moves into it and back to the trigger. `[(popoverOpen)]` opens it from the app, and bound one way leaves the decision to the app.

Each overlay's template gets `state`, `closed` while it is measured and `open` once it is placed and a frame has been drawn, so a transition or keyframes on it animate it in from where it is. Closed, it stays drawn, taking no pointer and hidden from screen readers, until what `closed` started has ended; opened again meanwhile, it turns back from where it got to in the same view, and it is not animated again when placed again while open. A tooltip opened while another is still animating out takes its place at once.

`@ng-native/fabric`'s engine gains `focusForAccessibility(node)`, which moves VoiceOver's or TalkBack's cursor to a node. The `tooltip` prop, the system's own tooltip, is unchanged.
