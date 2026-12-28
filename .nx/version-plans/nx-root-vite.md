---
__default__: patch
---

`nx g @ng-native/nx:app` and `:library` now add `vite` to the root `package.json` of a workspace whose projects are npm, Yarn or Bun workspace packages, such as Nx's TypeScript preset with npm, when it lists none.

Before, npm 11.21 installed Vite inside a new app and `@vitest/mocker`, which imports it, at the root, so `nx test` failed with "Cannot find package 'vite'". An existing workspace with that error is fixed by `npm install --save-dev vite` at its root. A pnpm workspace is unchanged.
