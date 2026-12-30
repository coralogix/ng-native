---
"@ng-native/web": patch
"@ng-native/expo": patch
---

A DOM component's `console.log`, `info`, `warn`, `error` and `debug` calls are logged on the app's console too in a debug build, after the component's file name, so they show in Metro's terminal rather than only in Safari's Web Inspector.
