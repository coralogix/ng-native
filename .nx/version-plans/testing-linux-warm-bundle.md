---
__default__: patch
---

On Linux, the device test pool's launcher now has Metro build the GTK host's bundle while it starts the host, and gives the app its time to connect once the bundle is built, as the macOS, iOS and Android launchers do.

Before, the host's own first request built the bundle, from cold on a new Metro cache, inside the time a launched app has to connect (90 seconds by default). The warm-up asks for the bundle from where the launcher runs, so a host in a container on a Mac has it built by the Metro on the Mac. A launcher given a `bundle` of its own asks Metro for nothing. A warm-up that fails leaves the bundle to the host's request, as before, and a host that exits first is not waited on and stops its warm-up.
