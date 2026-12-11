---
"@ng-native/expo": patch
---

`@ng-native/expo` exports `WebView`, so a `<web-view>` with no `(shouldStartLoadWithRequest)` handler loads its page on iOS and the desktop hosts instead of staying blank.

Importing it registers the element. Those platforms hold every navigation until the app answers; `WebView` lets each one go ahead unless the template binds `(shouldStartLoadWithRequest)`, which then answers with `allowNavigation(event, start)`.
