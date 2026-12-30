---
"@ng-native/desktop": patch
---

A program a macOS app starts (a shell, a dev server, a process from app native code) no longer inherits an ignored SIGTERM from the desktop host, so `kill` stops it again. The host still ends cleanly on SIGTERM itself.
