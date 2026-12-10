---
__default__: patch
---

On macOS and Linux a focused view, a `<text-input>` included, now gets `(keydown)` and `(keyup)` with `key`, `code`, `shiftKey`, `altKey`, `ctrlKey`, `metaKey` and `repeat`, the new `HandledKeys` directive (`[handledKeys]="['ArrowUp', 'ArrowDown']"`) keeps the presses it names from the host, and a text input's `(keyPress)` says which modifiers were held.

The events bubble from the focused view to each view it is inside, after the app's `[shortcut]`s and before the menus' key equivalents. They carry their fields on the event as a browser's do and in `$event.nativeEvent`. A press that matches a `handledKeys` chord exactly, on the focused view or one it is inside, still sends `(keydown)`, and the host does nothing else with it or its release: no text goes in, Space and Return press nothing, Tab moves no focus and no menu key equivalent runs. So `<text-input multiline handledKeys="Enter">` can send on Enter while Shift+Enter inserts a new line. A key event's `preventDefault()` does nothing, since the handler runs after the host has acted on the key. iOS, Android and the web host are unchanged: on the web host `(keydown)` is the DOM's own.

`@ng-native/eslint-plugin` now treats `(keydown)` and `(keyup)` as desktop events, as it does `(dblclick)`: `no-dom-events` reports them only in a project that builds for no desktop OS, and `desktop-only-events` warns of them where a project builds for a desktop OS and a phone. A key filter such as `(keydown.enter)` is reported everywhere, since it never fires on a device, and the build warns of one too.
