---
__default__: patch
---

A component's `.scss` or `.sass` `styleUrl` is now compiled with the app's `sass` package before the CSS engine reads it, so Sass variables, `@use`, mixins, loops and functions work, and an app with a `.scss` or `.sass` stylesheet now needs `sass` installed: without it the build fails, naming the stylesheet, even where the sheet holds only plain CSS.

`@use` finds a package's Sass by name in the `node_modules` of the app or of a workspace above it, or as a `pkg:` URL. A partial's relative `url()`s are read from the partial's own folder, and an edit to a partial a stylesheet loads hot-reloads its component and invalidates Metro's cache of it. `sass` 1.71 or later is an optional peer dependency of `@ng-native/metro`.
