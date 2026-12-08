import { Component } from '@angular/core';
import { NativeStackOutlet } from '@ng-native/router';

/** The shell: a native stack, whose screen carries Taiga's root. */
@Component({
  selector: 'app-root',
  imports: [NativeStackOutlet],
  template: ` <native-stack-outlet /> `,
  host: { '[style]': 'fill' },
})
export class App {
  protected readonly fill = { flex: 1 };
}
