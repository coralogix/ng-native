import { Component, inject } from '@angular/core';
import { StatusBar } from '@ng-native/device';
import { NativeStackOutlet } from '@ng-native/router';
import { ToastHost } from './overlays/toast-host.ts';
import { Settings } from './settings/settings-model.ts';

/**
 * The shell. Every feature lives on its own routed screen, so each can be exercised in
 * isolation and every visit pushes and pops the native stack.
 */
@Component({
  selector: 'app-root',
  imports: [NativeStackOutlet, ToastHost],
  template: `
    <native-stack-outlet />
    <x-toast-host />
  `,
  host: { class: 'screen' },
})
export class App {
  constructor() {
    // Dark text on the light palette, light text on the dark one, following the scheme and the
    // theme switch. A page can still push its own.
    inject(StatusBar).set({ style: 'auto' });
    // Applies the appearance kept from the last launch.
    inject(Settings);
  }
}
