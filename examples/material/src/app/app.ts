import { Component } from '@angular/core';
import { NativeStackOutlet } from '@ng-native/router';

/** The shell: a native stack, themed by Material's tokens, which `.material` carries. */
@Component({
  selector: 'app-root',
  imports: [NativeStackOutlet],
  template: ` <native-stack-outlet /> `,
  host: { class: 'material', '[style]': 'fill' },
})
export class App {
  protected readonly fill = { flex: 1 };
}
