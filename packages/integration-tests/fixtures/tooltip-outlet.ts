import { Component, signal } from '@angular/core';
import { Pressable } from '../../components/src/pressable.ts';
import { Text } from '../../components/src/text.ts';
import { TooltipOutlet, TooltipTrigger } from '../../components/src/tooltip-outlet.ts';
import { View } from '../../components/src/view.ts';

@Component({
  selector: 'x-tooltip-outlet',
  imports: [Pressable, Text, TooltipOutlet, TooltipTrigger, View],
  template: `
    <view nativeID="a" testID="a" tooltipTrigger="Hide the sidebar" tooltipSide="bottom"></view>
    <pressable nativeID="b" testID="b" [tooltipTrigger]="words()"></pressable>
    <tooltip-outlet nativeID="outlet" [openDelay]="40" [skipDelay]="150">
      <ng-template let-text let-side="side" let-arrow="arrow">
        <view nativeID="bubble" testID="bubble">
          <text testID="words">{{ text }}</text>
          <text testID="side">{{ side }}</text>
          <text testID="arrow">{{ arrow }}</text>
        </view>
      </ng-template>
    </tooltip-outlet>
  `,
})
export class TooltipOutletFixture {
  readonly words = signal('Close');
}
