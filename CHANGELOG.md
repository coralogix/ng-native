## 0.34.0 (2026-12-14)

### 🚀 Features

- Prebuilt desktop hosts are now built for React Native 0.88.2 in place of 0.88.1, and `@ng-native/template-desktop` and desktop-only apps from the generators get 0.88.2, so a desktop app still on `react-native` 0.88.1 builds its host from source until it moves to 0.88.2. ([#2155](https://github.com/coralogix/ng-native/pull/2155), [#2154](https://github.com/coralogix/ng-native/issues/2154))

  The CLI takes a prebuilt host only for the exact React Native version an app has, and a 0.88.2 host compiles in React Native 0.88.2's native changes, a fix to its runtime scheduler among them. To keep using a prebuilt host, run `npx expo install expo@~58.1.2`, then `npx expo install --fix`, which moves `react-native` to 0.88.2; an app that also runs on iOS then regenerates `ios/` with `npx expo prebuild -p ios --clean`. Until then, `ng-native-desktop` builds the macOS host from source, and a Linux host only on Linux of the architecture it is for.


### 🩹 Fixes

- `<expo-glass>`, `<expo-glass-container>`, `<expo-symbol>`, `<apple-sign-in-button>`, `<expo-live-photo>`, `<date-time-picker>` and `<segmented-control>` are now plain views on Android instead of ending the app when a screen that uses them opens. ([#2126](https://github.com/coralogix/ng-native/pull/2126), [#2125](https://github.com/coralogix/ng-native/issues/2125))

  Each library has a native view on iOS and none on Android, where React Native throws `Can't find ViewManager` on the main thread for a view it has no manager for. The views are unchanged on iOS, macOS and Linux. A view an app registers itself with `registerExpoView` for a module that has no Android view can name that by giving `viewName` as `{ android: null }`.

- On macOS, long lists change faster: clearing 1,000 rows of a view and two texts takes about 60 ms instead of 100, removing one row 17 ms instead of 72, swapping two rows 15 ms instead of 21, and replacing them all about 10% less time. ([#2109](https://github.com/coralogix/ng-native/pull/2109))

  A view that draws a background, a border or a shadow, or has a test ID, now holds its children on macOS, where before they were mounted beside it in its parent. AppKit takes longer to remove a view the more siblings it has, and a list of 1,000 such rows was one parent of 3,000 views.

  What draws stays the same. A view with a `z-index` inside such a view, or a positioned one inside a view that is not positioned, still draws past that view's later siblings, because a view with one inside it is mounted as before. Linux is unchanged.

  A view on macOS is also drawn again only when its size or its look changes, not each time it moves, so the rows below a removed one are not redrawn, and a plain view whose layer draws its background, corners and border has no bitmap behind it.

  A click on a child drawn past the edge of its parent, where the parent lets its content overflow, now focuses that child on macOS. Before, AppKit only looked for the clicked view inside each parent's frame, so a focusable child that overflowed a view with a role, a label or now a background took no focus.

- With `strictTemplates` on, as apps made from the template have it, a `sectionHeader`, `sectionItem`, `sectionSeparator`, `sectionEdgeSeparator`, `sectionFooter` or `virtualListSeparator` template that reads a property of what it is given, such as `{{ item.name }}`, no longer fails the app's type-check with "Object is of type 'unknown'". ([#2182](https://github.com/coralogix/ng-native/pull/2182))

  What these templates are given is now `any`, as in a `treeItem` template, so the properties read inside them are not type-checked: a misspelt `{{ item.nmae }}` compiles.

  `SectionHeader`, `SectionItem`, `SectionSeparator`, `SectionEdgeSeparator`, `SectionFooter` and `VirtualListSeparator` no longer default their type parameters to `unknown`, so one used as a type annotation without type arguments now fails with TS2314 ("Generic type requires type arguments"). Give it the row and section types, such as `SectionItem<Show, Season>`.

- On iOS, reordering, removing and clearing the rows of a long list mounts much faster. ([#2090](https://github.com/coralogix/ng-native/pull/2090))

  `@ng-native/platform` asks for a new `NgNativeMounting` module from `@ng-native/components` when an app mounts on iOS. It mounts the children a transaction moves within one parent as only the moves needed, where React Native removes and inserts every child after the first one moved. On React Native 0.88 it also keeps a paragraph's drawn text when the paragraph only changed position, and in a release build it removes a child view without the assertion that rebuilt its parent's list of subviews on every removal; on other React Native versions it leaves both as React Native has them. In the benchmark's release build on an iOS simulator with React Native 0.88, swapping two rows of 1,000 went from about 560 ms to 38 ms, removing one row from about 150 ms to 47 ms, clearing 1,000 rows from about 440 ms to 50 ms, and replacing 1,000 rows from about 840 ms to 455 ms; the clearing speed-up comes from the removal in a release build. Without the module, as in Expo Go, a list mounts as before.

- On iOS, a device-test development build now compiles in the same derived data folder whatever the native fingerprint, so a build with `USE_CCACHE=1` set can reuse what ccache kept from the build of an earlier fingerprint. ([#2092](https://github.com/coralogix/ng-native/pull/2092))

  The folder was named after the fingerprint, and every compile command carries its path, so ccache found no entry for a build that a changed fingerprint made necessary. The folder is emptied before each build.

- `flattenTree` is exported from `@ng-native/components`, so a tree can be shown on `<virtual-list>`: its visible nodes bound to `items`, depth first, each with its depth, its place among its siblings and whether it is expanded, for a `treeitem`'s `aria-level`, `aria-posinset`, `aria-setsize` and `aria-expanded`. iOS and Android read only the expanded state. ([#2148](https://github.com/coralogix/ng-native/pull/2148))
- On Hermes, an app gives back more of the memory its JavaScript heap grew to after it removes many views and goes idle. ([#2089](https://github.com/coralogix/ng-native/pull/2089))

  Hermes frees the objects of removed views but keeps the heap's memory, and returns at most one 4 MB segment of it per garbage collection. After the collection the engine already asks for once the app is idle, it now asks for more, one every 16 ms, while the heap keeps shrinking. It stops after 64 more, after two in a row that leave the heap no smaller, after one of those that takes longer than 8 ms, as soon as a commit changes something, or when other work holds the JavaScript thread up by more than 32 ms. After the collection forced on an app that stays busy for 10 seconds, it waits for the app's next idle second instead. Building and clearing 10,000 rows left an app holding about 150 MB on macOS and now 50 to 63 MB, and on the iOS simulator about 210 MB and now 112 to 146 MB, with operation times within run-to-run noise.

- `Contacts` on `@ng-native/expo/contacts` reads and writes the address book on iOS and Android, bound to `expo-contacts`, and keeps a contact an app owns up to date with `save()`. ([#2187](https://github.com/coralogix/ng-native/pull/2187))

  It answers queries of the address book, a contact by its id, and how much access the user granted, `'limited'` on iOS 18 and later. `create()` adds a contact, and `save()` replaces the one an app keeps, found by the id it answered last time, or creates it, one save at a time. It shows the system's contact picker and new-contact form, which need no permission, and keeps a signal of the address book's revision once `watch()` is called. On iOS it also reaches groups and containers, and from iOS 18 the picker for sharing more contacts. It is absent on macOS, Linux and the web.

  `<contact-access-button>` is Apple's contact access button on iOS 18 and later, registered with `registerExpoViews('contact-access-button')`, with typed inputs from `ContactAccessButton`. It is a plain view on Android.

- On macOS, the device test pool's launcher now has Metro build the host's bundle while `ng-native-desktop run` starts the host, and gives the app its time to connect once the bundle is built, as the iOS and Android launchers do. ([#2142](https://github.com/coralogix/ng-native/pull/2142), [#2140](https://github.com/coralogix/ng-native/issues/2140))

  Before, the host's own first request built the bundle, from cold on a new Metro cache, inside the time a launched app has to connect (90 seconds by default). A warm-up that fails leaves the bundle to that request, as before, and a host that exits first is not waited on and stops its warm-up.

- On Linux, the device test pool's launcher now has Metro build the GTK host's bundle while it starts the host, and gives the app its time to connect once the bundle is built, as the macOS, iOS and Android launchers do. ([#2153](https://github.com/coralogix/ng-native/pull/2153), [#2152](https://github.com/coralogix/ng-native/issues/2152))

  Before, the host's own first request built the bundle, from cold on a new Metro cache, inside the time a launched app has to connect (90 seconds by default). The warm-up asks for the bundle from where the launcher runs, so a host in a container on a Mac has it built by the Metro on the Mac. A launcher given a `bundle` of its own asks Metro for nothing. A warm-up that fails leaves the bundle to the host's request, as before, and a host that exits first is not waited on and stops its warm-up.

- New apps from `@ng-native/template`, `ng add @ng-native/schematics` and `@ng-native/nx`'s `application` generator now get `react-native` 0.88.2, the version `expo@58.1.2` expects, so `npx expo install --check` no longer reports `react-native@0.88.1 - expected version: 0.88.2` on a new app. ([#2155](https://github.com/coralogix/ng-native/pull/2155), [#2154](https://github.com/coralogix/ng-native/issues/2154))

  An existing app on `react-native` 0.88.1 that installs `expo@58.1.2` gets the same report: run `npx expo install --fix`, then regenerate `ios/` with `npx expo prebuild -p ios --clean`. The generators keep a workspace's own `react-native` 0.88.x without a warning.

- On iOS and Android, a `<safe-area-provider>` that reports its insets now sets the `--safe-area-inset-*` custom properties before the first frame, from the window's insets when the provider is created, so a stylesheet that clears the notch or the home indicator draws with them in the first frame. ([#2183](https://github.com/coralogix/ng-native/pull/2183))

  Native's first report of the same insets, about one frame after mount, then changes no token and no longer restyles and commits every view on screen. `Engine.updateTokens` skips tokens whose value has not changed, and the new `Engine.seedTokens` takes tokens without committing on the spot, leaving them to the next commit. The `SafeArea` service still reports nothing until the provider has been laid out.

- On the web, destroying an app that has a frame pending no longer throws "Illegal invocation". ([#2137](https://github.com/coralogix/ng-native/pull/2137), [#2136](https://github.com/coralogix/ng-native/issues/2136))

  The engine kept the browser's `cancelAnimationFrame` and called it as a method of its own, and a browser refuses that call on anything but the window. Unmounting an app, a hot reload, and rerunning a lesson's preview on the documentation site all hit it. iOS and Android were not affected, since Hermes's `cancelAnimationFrame` accepts any receiver.

- `<virtual-list>` takes `[virtualListStickyEnd]` beside `[virtualListStickyLevel]`: the level a row that does not pin closes, so it pushes off the pinned rows at that level or deeper. In a tree, an open folder pinned at its depth is now let go by the file or closed folder after its contents, instead of staying over them until the next open folder. ([#2149](https://github.com/coralogix/ng-native/pull/2149))
- `<tree-list>` is a new component in `@ng-native/components`: a tree, windowed on `<virtual-list>`, drawn from a `treeItem` template. Its list is a `tree` and each row a `treeitem` with its level, place among its siblings and expanded state (iOS and Android read the expanded state only); a press opens or closes a folder through `[(expanded)]`, `(itemPress)` reports every press, and `stickyLevels` pins open folders while their contents scroll. ([#2151](https://github.com/coralogix/ng-native/pull/2151))

  `<virtual-list>` gets `isPinned(index)` and `stickyInset(index)`, for scrolling a pinned row back to where it was held.

### ❤️ Thank You

- Ashley Hunter
- Dor Peled
- Francesco Agnoletto