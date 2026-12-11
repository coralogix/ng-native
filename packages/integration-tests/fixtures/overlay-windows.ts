import { Component, input, viewChild } from '@angular/core';
import { PopoverTrigger } from '../../components/src/popover-trigger.ts';
import { Pressable } from '../../components/src/pressable.ts';
import { Text } from '../../components/src/text.ts';
import { TooltipTrigger } from '../../components/src/tooltip-trigger.ts';
import { View } from '../../components/src/view.ts';

/** A window with a popover and a tooltip of its own, and no tooltip template: the default look. */
@Component({
  selector: 'x-overlay-window',
  imports: [PopoverTrigger, Pressable, Text, TooltipTrigger, View],
  template: `
    <pressable testID="open" [popoverTrigger]="card"><text>Open</text></pressable>
    <view testID="tip" #tip="tooltipTrigger" tooltipTrigger="Default look"></view>
    <ng-template #card let-close>
      <view testID="card"
        ><text testID="card-name">{{ name() }}</text></view
      >
    </ng-template>
  `,
})
export class OverlayWindow {
  readonly name = input('main');
  readonly tip = viewChild.required(TooltipTrigger);
}
