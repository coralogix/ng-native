---
"@ng-native/expo": patch
---

`@ng-native/expo` exports `WebView`, so a `<web-view>` with no `(shouldStartLoadWithRequest)` handler loads its page on iOS and the desktop hosts instead of staying blank.

Importing it registers the element. The view holds every navigation until the app answers; `WebView` lets each one to an origin `originWhitelist` lists go ahead (`http://*` and `https://*` by default) and opens any other in the app that handles it, as React's `WebView` does, unless the template binds `(shouldStartLoadWithRequest)`, which then answers with `allowNavigation(event, start)`.

On Android, react-native-webview sends a navigation to the JavaScript module `RNCWebViewMessagingModule`, which nothing registered without `@ng-native/web-compat`, so tapping a link in a web view was a fatal error. `WebView` registers it and dispatches each navigation on its view, so the binding works there too.
