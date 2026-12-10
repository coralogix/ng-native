import { Component } from '@angular/core';
import { NativeStackOutlet } from '@ng-native/router';

/** The shell: the native stack every screen is pushed on. */
@Component({
  selector: 'app-root',
  imports: [NativeStackOutlet],
  template: ` <native-stack-outlet /> `,
  styles: `
    :host {
      flex: 1;
    }
  `,
})
export class App {}
