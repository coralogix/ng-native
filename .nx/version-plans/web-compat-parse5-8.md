---
__default__: patch
---

`@ng-native/web-compat` now depends on parse5 8.1.1 or later, which fixes a denial of service in the HTML parser it reads markup with (`parse5` 7.0.0 to 8.1.0).

Markup also parses as in a browser where more than three formatting tags of the same name are properly nested, such as `<code>` in `<code>`: they stay as written, and were moved before.
