---
__default__: patch
---

A component's `.scss` or `.sass` `styleUrl` is now compiled with the app's `sass` package before the CSS engine reads it, so Sass variables, `@use`, mixins, loops and functions work, and a build without `sass` installed fails naming the stylesheet instead of dropping its rules.

`@use` finds a package's Sass in the app's `node_modules` by name or as a `pkg:` URL, and an edit to a partial a stylesheet loads hot-reloads its component and invalidates Metro's cache of it. `sass` 1.71 or later is an optional peer dependency of `@ng-native/metro`.
