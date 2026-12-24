---
__default__: patch
---

The engine's idle heap trimmer now cancels any running trim timer before starting a new idle collection, and schedules no further timers when a collection disposes the engine.

Before, destroying more committed views without dirtying the tree while a trim loop was running let a second idle collection overwrite `trim` without clearing the first timer, leaving that timer running past `dispose()`. Disposing the engine inside a collection callback also left the next trim or idle timer scheduled.
