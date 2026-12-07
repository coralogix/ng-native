---
__default__: patch
---

On Hermes, an app gives back more of the memory its JavaScript heap grew to after it removes many views and goes idle.

Hermes frees the objects of removed views but keeps the heap's memory, and returns at most one 4 MB segment of it per garbage collection. After the collection the engine already asks for once the app is idle, it now asks for more, one every 16 ms, while the heap keeps shrinking. It stops after 64 more, after two in a row that leave the heap no smaller, after one of those that takes longer than 8 ms, as soon as a commit changes something, or when other work holds the JavaScript thread up by more than 32 ms. After the collection forced on an app that stays busy for 10 seconds, it waits for the app's next idle second instead. Building and clearing 10,000 rows left an app holding about 150 MB on macOS and now 50 to 63 MB, and on the iOS simulator about 210 MB and now 112 to 146 MB, with operation times within run-to-run noise.
