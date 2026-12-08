---
__default__: patch
---

On macOS, the device test pool's launcher now has Metro build the host's bundle while `ng-native-desktop run` starts the host, and gives the app its time to connect once the bundle is built, as the iOS and Android launchers do.

Before, the host's own first request built the bundle, from cold on a new Metro cache, inside the time a launched app has to connect (90 seconds by default). A warm-up that fails leaves the bundle to that request, as before, and a host that exits first is not waited on and stops its warm-up.
