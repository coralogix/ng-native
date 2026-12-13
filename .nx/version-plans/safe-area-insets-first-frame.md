---
__default__: patch
---

On iOS and Android, a `<safe-area-provider>` now sets the `--safe-area-inset-*` custom properties before the first frame, from the window's insets as react-native-safe-area-context measured them at startup, so a stylesheet that clears the notch or the home indicator draws with them in the first frame.

Native's first report of the same insets, about one frame after mount, then changes no token and no longer restyles and commits every view on screen. `Engine.updateTokens` skips tokens whose value has not changed, and the new `Engine.seedTokens` takes tokens without committing on the spot, leaving them to the next commit. The `SafeArea` service still reports nothing until the provider has been laid out.
