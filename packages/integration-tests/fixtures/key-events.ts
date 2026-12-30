import { Component, signal } from '@angular/core';
import { HandledKeys } from '../../components/src/handled-keys.ts';
import { TextInput } from '../../components/src/text-input.ts';
import { View } from '../../components/src/view.ts';

@Component({
  selector: 'x-key-events',
  imports: [HandledKeys, TextInput, View],
  template: `
    <view testID="menu" [handledKeys]="['ArrowUp', 'ArrowDown']" (keydown)="log('menu', $event)">
      <view
        testID="item"
        tabIndex="0"
        (keydown)="log('item', $event)"
        (keyup)="log('up', $event)"
      ></view>
    </view>
    <text-input testID="composer" multiline handledKeys="mod+Enter"></text-input>
    <view testID="plain"></view>
  `,
})
export class KeyEvents {
  readonly heard = signal<[string, unknown][]>([]);
  /** What each event's `target` was: the node, never the payload's react tag. */
  readonly targets: string[] = [];
  log(who: string, event: KeyboardEvent): void {
    event.preventDefault();
    this.targets.push(typeof event.target);
    const { key, code, shiftKey, altKey, ctrlKey, metaKey, repeat } = event;
    const seen = { key, code, shiftKey, altKey, ctrlKey, metaKey, repeat };
    const { target: _, ...native } = (event as unknown as { nativeEvent: { target?: unknown } })
      .nativeEvent;
    this.heard.update((all) => [...all, [who, seen], [who, native]]);
  }
}
