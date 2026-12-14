---
'@ng-native/testing': patch
---

On Windows, a device test run now stops the Metro it started when the run ends, where it used to wait on it forever and leave it running.

The run stopped Metro by signalling its process group with a negative pid, which Windows does not support, so the signal never reached Metro. On Windows it now ends Metro itself, and Metro's workers end with it. Metro also no longer outlives a run that is killed before it can stop it.
