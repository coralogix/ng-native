---
title: Global shortcuts
summary: System-wide shortcuts on macOS, which reach the app while another app is in front.
---

# Global shortcuts

A `[shortcut]` or a menu item's shortcut works while the app is in front. `GlobalShortcuts` takes
one that reaches the app while another app is in front, as a media player's play key or a
launcher's summon key does. macOS has them; on Linux, iOS and Android `available()` is `false` and
`register` answers `null`.

## Taking one

```ts
import { Component, inject, type OnDestroy } from '@angular/core';
import { GlobalShortcuts } from '@ng-native/device';

@Component({ selector: 'app-player', template: '' })
export class Player implements OnDestroy {
  private readonly release = inject(GlobalShortcuts).register('mod+alt+P', () => this.play());

  play(): void {}

  ngOnDestroy(): void {
    this.release?.();
  }
}
```

The shortcut is written as `[shortcut]` writes one, with `mod` for Cmd. `register` answers the
function that gives it back, or `null` when macOS refuses the chord, as it does one this app
already holds, or a key a Mac keyboard lacks (`Insert`, `Pause`, `ScrollLock`, `ContextMenu`).
macOS does not refuse a chord another app holds, so a clash with another app cannot be detected.
Each takes only that exact chord, and needs no Accessibility permission. A reload
gives back every shortcut the app held.

## Reference

<!-- api: GlobalShortcuts -->

## Compatibility

<!-- platforms: GlobalShortcuts -->
