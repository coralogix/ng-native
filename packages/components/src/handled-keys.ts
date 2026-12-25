import { Directive, ElementRef, effect, inject, input } from '@angular/core';
import { OS, parseShortcut } from '@ng-native/device';
import { HostEngine, type HostNode } from '@ng-native/fabric';

/**
 * The key presses a view's `(keydown)` handlers own, on macOS and Linux, written as `[shortcut]`
 * writes one: `handledKeys="Enter"`, or `[handledKeys]="['ArrowUp', 'ArrowDown', 'mod+Enter']"`.
 * A press that matches one exactly (that key, with exactly those modifiers) on the focused view or
 * one of its ancestors still sends `(keydown)`, but the host does nothing else with it or its
 * release: no text goes into a text input, no Space or Return press, no Tab move, no menu key
 * equivalent. So a composer with
 * `handledKeys="Enter"` sends on Enter while Shift+Enter still inserts a new line.
 *
 * It stands in for `preventDefault()`, which would come too late: a handler runs on the JavaScript
 * thread after the host has acted on the key. App `[shortcut]`s come first.
 *
 * The host contract: the view takes a `handledKeys` prop of `{ key, meta, ctrl, alt, shift }`
 * chords, as `parseShortcut` reads them for the OS. iOS, Android and the web host get none; on
 * the web host `(keydown)` is the DOM's own, and its `preventDefault()` works.
 */
@Directive({ selector: '[handledKeys]' })
export class HandledKeys {
  readonly handledKeys = input.required<string | readonly string[]>();

  constructor() {
    const os = inject(OS);
    if (os !== 'macos' && os !== 'linux') return;
    const node = inject(ElementRef).nativeElement as HostNode;
    const engine = inject(HostEngine);
    effect(() => {
      const keys = this.handledKeys();
      const chords = (typeof keys === 'string' ? [keys] : keys).map((key) =>
        parseShortcut(key, os),
      );
      engine.setProp(node, 'handledKeys', chords);
    });
  }
}
