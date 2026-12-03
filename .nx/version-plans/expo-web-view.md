---
"@ng-native/expo": patch
---

`@ng-native/expo` exports `WebView`, for `<web-view>`. Imported, it registers the element, and it lets each navigation go ahead unless the template binds `(shouldStartLoadWithRequest)`, which then answers with `allowNavigation(event, start)`. Without it, a `<web-view>` with no handler holds its first navigation and stays blank.
