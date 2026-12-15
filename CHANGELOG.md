## 0.34.1 (2026-12-15)

### 🩹 Fixes

- On iOS before 26, a screen presented as a `modal`, `formSheet` or `pageSheet` now gets the system background when its page paints none, instead of being transparent. ([#2197](https://github.com/coralogix/ng-native/pull/2197))

  iOS 26 draws a sheet's surface itself, behind the screen, so a page written for it can leave its background unset. Earlier versions of iOS draw nothing there, and the screen under the sheet showed through its content. A background the page gives itself, from its stylesheet or a host binding, still wins. Android and iOS 26 and later are unchanged.

- On Windows, a device test run now stops the Metro it started when the run ends, where it used to wait on it forever and leave it running. ([#2196](https://github.com/coralogix/ng-native/pull/2196), [#2195](https://github.com/coralogix/ng-native/issues/2195))

  The run stopped Metro by signalling its process group with a negative pid, which Windows does not support, so the signal never reached Metro. On Windows it now ends Metro itself, and Metro's workers end with it. Metro also no longer outlives a run that is killed before it can stop it.

### ❤️ Thank You

- Ashley Hunter
- Elazar Zadiki @elazarza