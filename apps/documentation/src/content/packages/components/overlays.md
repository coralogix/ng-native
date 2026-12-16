---
title: Tooltips and popovers
summary: A tooltip and a popover the app draws and styles, placed at an element inside the window.
art: overlays
---

# Tooltips and popovers

`tooltipTrigger` and `popoverTrigger` open an overlay at an element, drawn with the app's own
template and CSS over the window the element is in. Where it goes is `placeFloating`, the placement
Floating UI and Radix use: a side and an alignment, a gap, a flip to another side when there is no
room, a shift to stay inside the window, an offset for an arrow, and the room left for the overlay.

The other two are the system's own: `tooltip="Close"` on a view is AppKit's tooltip on macOS, and a
`<modal [anchor]>` is a native popover (see [Which popover](#which-popover)).

## The smallest useful example

Nothing else goes in the app: as the first overlay opens in a window, `Overlays` puts a layer last
in that window's root, filling it, so the overlay is drawn over everything else, and keeps it there
for the window's life. An element in a `<modal>`, a sheet or a screen of a native stack gets its
overlays in a layer last in that, which is presented over the root, so a tooltip in a dialog is
drawn over the dialog; that layer goes with it. The layer takes the pointer only where an overlay
that takes it is drawn.
A tooltip is a plain dark pill with its text until the window has an `overlayTooltip` template,
the tooltips' look:

```angular-html
<pressable tooltipTrigger="Hide the sidebar" tooltipSide="bottom" [tooltipSideOffset]="6">
  <svg-icon name="sidebar" />
</pressable>

<pressable [popoverTrigger]="filters" [popoverSideOffset]="8"><text>Filter</text></pressable>
<ng-template #filters let-close>
  <view class="card">
    <filter-options />
    <pressable (press)="close()"><text>Done</text></pressable>
  </view>
</ng-template>

<ng-template overlayTooltip let-text let-side="side" let-arrow="arrow">
  <view class="tip" [attr.data-side]="side">
    <view class="arrow" [style.left.px]="arrow"><view class="point"></view></view>
    <view class="pill"
      ><text>{{ text }}</text></view
    >
  </view>
</ng-template>
```

`overlayTooltip` goes anywhere in a window, once, usually in its root component, and its CSS is
that component's. An app with several windows gives each window's root one.

The arrow is the half of a turned square that its 14 by 7 box shows, so all of it is inside the
tooltip and `tooltipSideOffset` is the gap between its point and the element. This covers `top` and
`bottom`; `left` and `right` turn the box to 7 by 14 and move it with `[style.top.px]`.

```css
.tip {
  align-items: center;
}
.tip[data-side='top'] {
  flex-direction: column-reverse;
}
.pill {
  padding: 4px 10px;
  border-radius: 12px;
  background-color: #1c1c1e;
}
.arrow {
  width: 14px;
  height: 7px;
  overflow: hidden;
  align-items: center;
}
.point {
  width: 10px;
  height: 10px;
  margin-top: 2px;
  background-color: #1c1c1e;
  transform: rotate(45deg);
}
.tip[data-side='top'] .point {
  margin-top: -5px;
}
```

## A tooltip

A tooltip opens after `openDelay` (500ms) of a mouse or trackpad resting on the element, or the
element's own `tooltipOpenDelay`. It opens at once when the keyboard moves focus to
the element, and at once on another element entered within `skipDelay` (300ms) of one closing.

As the pointer leaves, it stays for `closeDelay` (100ms), long enough to move onto it, and stays
while the pointer is on it, so its text can be read (WCAG 1.4.13).
`tooltipDisableHoverableContent` closes it as the pointer leaves the element instead, and the
tooltip then takes no pointer at all. Escape, losing focus, a press on the element and a scroll of a
scroll view the element is in close it too, and so do the element being removed or hidden
(`display: none` on it or a view around it), the screen it is on being covered by another or left
for another tab, its window losing focus, and the app leaving the foreground. `tooltipDisabled`
opens none, and closes one that is open. A tooltip that a scroll closes follows the element while
it animates out. One whose element is removed, hidden or covered goes at once, with no animation,
as Floating UI hides one whose element is hidden: there is nothing left for it to point at.

The text is the element's accessibility hint, which VoiceOver on macOS reads as its help, so the
tooltip itself is hidden from screen readers, and it never takes focus. `tooltipData` reaches the
template as `let-data`, for a tooltip that shows more than text, such as a shortcut beside it:

```angular-html
<pressable tooltipTrigger="Save" [tooltipData]="{ keys: '⌘S' }">...</pressable>

<ng-template overlayTooltip let-text let-data="data">
  <view class="pill">
    <text>{{ text }}</text>
    @if (data?.keys) {
      <text class="keys">{{ data.keys }}</text>
    }
  </view>
</ng-template>
```

The three delays are the app's, on the `Overlays` service, set once as the app starts:

```ts
import { Overlays } from '@ng-native/components';

const overlays = inject(Overlays);
overlays.openDelay = 700;
overlays.skipDelay = 300;
overlays.closeDelay = 100;
```

## A popover

`popoverTrigger` on a `<pressable>` takes the popover's content as an `<ng-template>`, whose
`let-close` (also `let-close="close"`) closes it. A press on the trigger opens and closes it, and a
press anywhere outside it and the trigger, Escape or `close()` closes it. Its view is a dialog to a
screen reader, and the trigger says whether it is expanded.

As it opens, the first text field inside it gets the keyboard, and the screen reader moves to the
first focusable view inside it, or to the popover itself. As it closes, the field gives the
keyboard back and the screen reader moves back to the trigger.

It opens and closes by itself, or from the app with `[(popoverOpen)]`. Bound one way, as
`[popoverOpen]` with `(popoverOpenChange)`, the app decides: a press, Escape or `close()` only asks.

```angular-html
<pressable [popoverTrigger]="share" [(popoverOpen)]="sharing">...</pressable>
```

When a scroll view the trigger is in scrolls, the popover follows the trigger. On iOS, Android and
macOS the nearest scroll view moves it on the native side, and it is flipped or shifted as
JavaScript hears of the scroll; a scroll view further out moves it from JavaScript, a frame later.
On iOS and macOS it is drawn in the frame the trigger moves. On Android, while the scroll moves, it
is drawn one frame ahead of the trigger (about 3pt on a slow drag), and exactly with it once the
scroll stops. Measuring the popover mid-scroll gives where it is drawn, as of the last scroll
event. A popover whose trigger is removed goes at once. A finger that drags the page, outside the
popover, is a scroll and not a press, so it leaves the popover open.
`popoverHideWhenDetached` hides it while the trigger is scrolled out of that scroll view.

### Which popover

A `<modal [anchor]>` is the system's popover: `NSPopover` on macOS and a popover window on Linux,
with the system's look, its own window and the system's dismissal, and a plain modal on iOS and
Android. Use it for a native look, or for content that has to leave the window's bounds. Use
`popoverTrigger` for a popover in the app's own look that is the same on every OS, placed with
the options below and drawn inside the window.

## Animating in and out

Every overlay's template is given `state`, `open` or `closed`, for a transition or keyframes on it,
and `side` and `align`, so it can come from the side it opened on. Bind them onto the template's
own element: the app's stylesheet reaches only the app's elements, not the layer's.

- It is `closed` while the overlay is measured, hidden, and `open` once it is placed and a
  frame has been drawn, so an animation starts where the overlay is, from its first frame.
- Closed, the overlay stays drawn until every transition and keyframes in it that `closed` started
  has ended, and is then taken away. Meanwhile it takes no pointer and screen readers skip it. A
  popover gives the keyboard and the screen reader back to its trigger as it closes, not once it
  has gone. An animation that repeats forever, such as a spinner, is not waited for.
- Opened again before that, it turns back from where it got to, in the same view: a transition
  eases back from the value it had reached.
- Placed again while open (new text, a rotation, the trigger moving), nothing starts over: only
  where it is drawn changes.
- One tooltip is drawn at a time. Moving straight to another element within `skipDelay` takes the
  one closing away at once, as Radix does, and the next opens with its own animation.

A tooltip that fades and scales from its element. The transition's time and curve are the ones of
the style it goes to, so it opens over 150ms and closes over 100ms:

```angular-html
<ng-template overlayTooltip let-text let-state="state" let-side="side">
  <view class="tip" [attr.data-state]="state" [attr.data-side]="side">
    <view class="pill"
      ><text>{{ text }}</text></view
    >
  </view>
</ng-template>
```

```css
.tip {
  transition-property: opacity, transform;
  transition-duration: 150ms;
  transition-timing-function: ease-out;
  transform: scale(1);
}
.tip[data-state='closed'] {
  opacity: 0;
  transform: scale(0.9);
  transition-duration: 100ms;
  transition-timing-function: ease-in;
}
.tip[data-side='top'] {
  transform-origin: bottom;
}
.tip[data-side='bottom'] {
  transform-origin: top;
}
@media (prefers-reduced-motion: reduce) {
  .tip[data-state][data-side] {
    transform: none;
    transition-property: opacity;
  }
}
```

A bubble with an arrow that is shifted in from the screen's edge has its arrow off its middle,
so scaling it about `transform-origin` moves the arrow's point off the trigger while it animates.
Scale it about the point instead. Bind the template's `arrow` as a custom property,
`[style.--arrow]="arrow + 'px'"`, and move over to the point, scale and move back, in the CSS, so
the Reduce Motion rule above still takes the scale away:

```css
.tip[data-side='top'],
.tip[data-side='bottom'] {
  transform: translateX(var(--arrow)) scale(1) translateX(calc(-1 * var(--arrow)));
}
.tip[data-state='closed'][data-side='top'],
.tip[data-state='closed'][data-side='bottom'] {
  transform: translateX(var(--arrow)) scale(0.9) translateX(calc(-1 * var(--arrow)));
}
```

The same with `translateY` on the left and right. Keep the Reduce Motion rule after these: its
`.tip[data-state][data-side]` is as specific as they are, so it wins by coming last.

A popover that slides in from its trigger, whichever side it settled on:

```angular-html
<ng-template #filters let-close let-state="state" let-side="side">
  <view class="pop" [attr.data-state]="state" [attr.data-side]="side">
    <filter-options />
  </view>
</ng-template>
```

```css
.pop {
  transition-property: opacity, transform;
  transition-duration: 200ms;
  transition-timing-function: ease-out;
}
.pop[data-side='top'],
.pop[data-side='bottom'] {
  transform: translateY(0px);
}
.pop[data-side='left'],
.pop[data-side='right'] {
  transform: translateX(0px);
}
.pop[data-state='closed'] {
  opacity: 0;
  transition-duration: 150ms;
  transition-timing-function: ease-in;
}
@media (prefers-reduced-motion: reduce) {
  .pop,
  .pop[data-state='closed'] {
    transition-property: opacity;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .pop[data-state='closed'][data-side='top'] {
    transform: translateY(8px);
  }
  .pop[data-state='closed'][data-side='bottom'] {
    transform: translateY(-8px);
  }
  .pop[data-state='closed'][data-side='left'] {
    transform: translateX(8px);
  }
  .pop[data-state='closed'][data-side='right'] {
    transform: translateX(-8px);
  }
}
```

`prefers-reduced-motion` follows the system's Reduce Motion setting on iOS, Android and macOS once
`watchConditions(app.engine)` runs, as a generated app's `main.ts` has it (see
[accessibility](/packages/device/accessibility)), so with it on, both fade in and out where they
are, with no movement: Reduce Motion takes away motion, not every change.

Keyframes work the same way, on `[data-state='open']` and `[data-state='closed']`. Angular's
`animate.leave` on an element of the template keeps the overlay drawn too, but Angular cannot call a
leave back once it has started, so an overlay opened again meanwhile is drawn a second time beside
it, and `animate.enter` starts as the overlay is created, while it is still being measured. `state`
has neither problem.

## Placement

Both triggers take the same options, prefixed `tooltip` or `popover`: `tooltipSide`,
`popoverAlign`, and so on. The overlay is placed on `side` of the element (`top` for a tooltip,
`bottom` for a popover), at `align` along it, `sideOffset` away and `alignOffset` in from a `start`
or `end` alignment. When it would leave the window, it is first shifted along the element's edge,
no further than keeps it touching the element, and then flipped to the opposite side, or tried in
`fallbackPlacements` order. The window here is the window less its safe area (the notch, the
Dynamic Island, the status, navigation and home indicator bars), less `collisionPadding`. The safe
area is what a [`<safe-area-provider>`](/packages/components/safe-area) at the root reports; without
one it is the whole window.

The overlay is measured and kept hidden until it has been, and is placed again while it is open
when its size changes (new text), when the window resizes or rotates, and when the element moves.

The template is given where it settled, for its CSS: `side` and `align` (and `state`, see
[Animating in and out](#animating-in-and-out)); `arrow`, how far the
element's centre is from the overlay's along the edge (0 when centred, and the shift when it was
kept inside), so an arrow centred by flexbox and moved by `[style.left.px]="arrow"` (or `top` on a
side placement) points at the element; and `availableWidth` and `availableHeight`, the room inside
the window there, for a long list to cap itself with `[style.max-height.px]`. Centre the arrow with
flexbox rather than `left: 50%`, which by default is a percentage of the overlay's content box, not
its padding box (see `layoutConformance`).

`placeFloating` is the placement on its own, for an overlay an app draws itself:

```ts
import { placeFloating } from '@ng-native/components';

const { x, y, side, arrow } = placeFloating({
  anchor: { x: 120, y: 80, width: 44, height: 44 },
  floating: { width: 200, height: 40 },
  boundary: { x: 0, y: 47, width: 393, height: 771 },
  side: 'top',
  sideOffset: 6,
  collisionPadding: 8,
});
```

| Option                      | Default                            | What it does                                                                                                                  |
| --------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `anchor`                    | required                           | The element's frame, in the same coordinates as `boundary`.                                                                   |
| `floating`                  | required                           | The overlay's width and height.                                                                                               |
| `boundary`                  | required                           | The frame to stay inside.                                                                                                     |
| `side`                      | `'bottom'`                         | `top`, `right`, `bottom` or `left` of the anchor.                                                                             |
| `align`                     | `'center'`                         | `start`, `center` or `end` along that side.                                                                                   |
| `sideOffset`                | `0`                                | The gap to the anchor.                                                                                                        |
| `alignOffset`               | `0`                                | A shift inward from a `start` or `end` alignment. Ignored when centred.                                                       |
| `avoidCollisions`           | `true`                             | Flip and shift to stay inside `boundary`; `false` does neither.                                                               |
| `fallbackPlacements`        | the opposite side (and alignments) | The placements tried in order when the asked one overflows, such as `['left', 'right-start']`.                                |
| `fallbackAxisSideDirection` | `'none'`                           | After the default fallbacks, try the perpendicular sides, `start` (left or top) or `end` first.                               |
| `fallbackStrategy`          | `'bestFit'`                        | When nothing fits: the placement that overflows least, preferring top and bottom, or `'initialPlacement'`, the asked one.     |
| `flipAlignment`             | `true`                             | Whether the default fallbacks for `start` or `end` try the opposite alignment, on this side and then the opposite one.        |
| `collisionPadding`          | `0`                                | Room kept free inside `boundary`, on every side or per side: `{ top: 8, bottom: 8 }`.                                         |
| `arrowPadding`              | `0`                                | How close the arrow may come to the overlay's ends. An aligned overlay moves along when its arrow could not reach the anchor. |
| `arrowSize`                 | `0`                                | The arrow's length along the edge, so `arrow` keeps it whole.                                                                 |

It answers `{ x, y, side, align, arrow, availableWidth, availableHeight }`, with `x` and `y` the
overlay's top-left corner in `boundary`'s coordinates.

## Platform differences

- A finger opens no tooltip. A mouse or trackpad does on macOS and Linux, and on an iPad or an
  Android device with one connected once the app turns on pointer events (the `pointerEvents`
  option of `@ng-native/expo`'s config plugin).
- Keyboard focus opens a tooltip on macOS and Linux only: iOS and Android do not say which focus
  came from a key. An app opens one from code with `show()` on the trigger,
  `#tip="tooltipTrigger"`, and closes it with `hide()`.
- Escape closes the last overlay opened, from a hardware keyboard on iOS and Android.
- The screen reader moves into a popover and back on iOS and Android. On macOS and Linux it stays
  where it was, and on every OS the keyboard moves only into a text field, not to another
  focusable view.
- A popover opens on a press on every OS.

## In a test

Both open in a Node test as they do in the app. A hover is `fireEvent(node, 'pointerEnter', {
pointerType: 'mouse' })`, a press `fireEvent.press(node)`, and the overlay is placed from the frames
the test gives its element, the window's overlay layer (`nativeID` `overlays`) and the overlay's
view in `fabric.frames`. The tooltip is hidden from screen readers, so a query finds its content
with `{ includeHiddenElements: true }`.

## Reference

<!-- api: Overlays -->

<!-- api: OverlayTooltip -->

<!-- api: TooltipTrigger -->

<!-- api: PopoverTrigger -->
