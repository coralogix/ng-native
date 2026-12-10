---
title: Safe area
summary: Keep content clear of the notch, status bar and home indicator with safe-area-provider
  and safe-area-view.
art: safe-area
---

# Safe area

The safe area is the part of the screen nothing else draws over: inside the status bar, the notch
or Dynamic Island, the home indicator, and on Android the navigation bar. Two components keep
content inside it: `<safe-area-provider>` measures it, and `<safe-area-view>` insets its content by
it. The numbers themselves, for code that needs them, come from the
[`SafeArea`](/packages/device/safe-area) service in `@ng-native/device`.

The platform puts a provider around each window's root, so an app does not write one there: it
measures the window's safe area and reports it, and every `<safe-area-view>` in the window finds
it above. It is there wherever `react-native-safe-area-context` is installed, which the template
and Expo Go include, on iOS, Android, macOS and Linux. One an app writes at its root measures the
same frame and reports nothing.

A screen presented outside the window's view tree - a modal, or a sheet - needs a
`<safe-area-provider>` of its own, because the root one is not above it. A `<safe-area-view>`
looks for a provider once, as it first enters the window and before it has been laid out, and
with none it reads its own insets, which are zero at that point, so content under the notch looks
fine until a later update moves it. Give that provider `[reportInsets]="false"` so its own
measurements do not overwrite the app-wide safe area while it is on screen.

```html
<safe-area-provider [reportInsets]="false" class="flex-1">
  <safe-area-view [edges]="['bottom']" class="flex-1">
    <text>A sheet's content</text>
  </safe-area-view>
</safe-area-provider>
```

`<safe-area-view>` applies the insets as padding (or, with `mode="margin"`, as margin) natively,
in the same layout pass as everything else, so there is no frame where content sits under the
notch before moving clear of it. `edges` chooses which sides matter - a screen already under a
native header usually only wants `[edges]="['bottom']"` - and defaults to insetting all four when
left unset. A per-edge object lets one edge take the larger of its own padding or the inset
(`'maximum'`), add to it (`'additive'`, the default for a listed edge), or ignore it (`'off'`).

```html
<safe-area-view [edges]="['bottom']" class="flex-1">
  <text>Content that should not sit under the home indicator</text>
</safe-area-view>
```

Inside a tab, the root provider's insets stop short of the tab bar: it measures the window from
the root, above the bar, so a `<safe-area-view>` there clears the home indicator and nothing more.
Content pinned to the bottom of a tab uses `<tab-safe-area-view>` from `@ng-native/router`, which
asks the tab screen what the bar covers - see
[Content above the tab bar](/packages/router/tabs#content-above-the-tab-bar). Under a clear
navigation bar it is the same: the provider knows the status bar and not the bar, and a page that
starts behind it uses `<screen-safe-area-view>` - see
[A page under the bar](/packages/router/header#a-page-under-the-bar). The custom properties below
have the same limit.

The same insets are also published as CSS custom properties - `--safe-area-inset-top`, `-right`,
`-bottom` and `-left` - so a stylesheet can reach for them directly, the native equivalent of
`env(safe-area-inset-bottom)` on the web:

```css
.floating-button {
  margin-bottom: var(--safe-area-inset-bottom, 0px);
}
```

`env(safe-area-inset-bottom)` and the other three sides compile to the same custom properties, so a
stylesheet shared with the web can keep its `env()`.

The root provider publishes them, the macOS and Linux title bar ones too, once it has been laid
out. Without `react-native-safe-area-context` there is none, so they are never set: each `var()`
stays at its fallback, and in development the first one read warns once.

On macOS, `--safe-area-inset-titlebar-leading` is how far the window's close, minimise and zoom
buttons reach into the pane that last reported, from its leading edge, so a toolbar row can start
clear of them: their width in a window with no sidebar and in the sidebar pane they sit over, and
`0px` in the content pane beside a sidebar, which they do not reach. It is one value for the app,
not one per pane: it holds what the most recent provider reported, so a content pane that reports
after the sidebar sets it to `0px` until the sidebar reports again. It is `0px` on every other OS
but Linux.

`--safe-area-inset-titlebar-trailing` is the same measure from the pane's trailing edge, for window
controls on that side. It is `0px` on macOS, whose controls are on the leading side, and on every
other OS but Linux.

On Linux, both are set in a window whose content runs under its header bar (`titleBar:
'transparent'` or `'hidden'`): how far the controls before and after the colon of the desktop's
`gtk-decoration-layout` reach in, so GNOME's close button is a trailing inset and a layout with the
buttons on the left is a leading one. `--safe-area-inset-top` is the header bar's height there. In a
window with the default title bar the content sits below the header bar, and all of them are `0px`.

Both components need `react-native-safe-area-context` installed; without it they render as
unimplemented views rather than doing nothing quietly.

## Reference

<!-- api: SafeAreaProvider -->
<!-- api: SafeAreaView -->
