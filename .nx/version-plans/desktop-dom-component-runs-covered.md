---
"@ng-native/desktop": patch
---

On macOS a `<dom-component>` keeps running while its window is covered or the screen is locked: its animation frames and timers no longer stop or slow down, as the app's native views keep drawing. WebKit's own throttling of a hidden page is turned off for DOM components only, partly through WebKit settings that are not public; a `<web-view>` throttles as before. The page's web view is also in its window before its first page starts, so the page sees its real size from the first frame.
