---
__default__: patch
---

A Back navigation whose guard redirects to a route that fails or is refused now leaves the native history stack and cursor where they were before Back ran.

Before, `discardFailedEntries()` kept the entry depth across a guard's redirect but cleared the recorded Back move on the redirected `NavigationStart`, so when the redirected navigation rolled back (with either `deferred` or `eager` `urlUpdateStrategy`), the entry Back had reached stayed overwritten with the current URL and the cursor stayed behind it.
