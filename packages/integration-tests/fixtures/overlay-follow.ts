import { Component, inject, signal } from '@angular/core';
import { OverlayTooltip, Overlays } from '../../components/src/overlays.ts';
import { PopoverTrigger } from '../../components/src/popover-trigger.ts';
import { Pressable } from '../../components/src/pressable.ts';
import { ScrollView } from '../../components/src/scroll-view.ts';
import { TooltipTrigger } from '../../components/src/tooltip-trigger.ts';
import { View } from '../../components/src/view.ts';

/**
 * Overlays that fade in and out, at triggers in a scroll view and at triggers that are removed or
 * hidden while one is open.
 */
@Component({
  selector: 'x-overlay-follow',
  imports: [OverlayTooltip, PopoverTrigger, Pressable, ScrollView, TooltipTrigger, View],
  template: `
    <scroll-view nativeID="scroller" testID="scroller">
      <pressable
        nativeID="s"
        testID="s"
        [popoverTrigger]="card"
        popoverSide="top"
        [popoverHideWhenDetached]="true"
      ></pressable>
      <view nativeID="t" testID="t" tooltipTrigger="Scrolls"></view>
    </scroll-view>
    @if (present()) {
      <view nativeID="x" testID="x" tooltipTrigger="Removed"></view>
      <pressable nativeID="q" testID="q" [popoverTrigger]="card"></pressable>
    }
    <view
      nativeID="h"
      testID="h"
      tooltipTrigger="Hidden"
      [style.display]="hidden() ? 'none' : 'flex'"
    ></view>
    <ng-template #card let-state="state">
      <view testID="card" class="fade" [attr.data-state]="state"></view>
    </ng-template>
    <ng-template overlayTooltip let-text let-state="state">
      <view class="fade" [attr.data-state]="state" [testID]="'tip-' + text"></view>
    </ng-template>
  `,
  styles: `
    .fade {
      opacity: 0;
      transition: opacity 100ms linear;
    }
    .fade[data-state='open'] {
      opacity: 1;
    }
  `,
})
export class OverlayFollowFixture {
  readonly present = signal(true);
  readonly hidden = signal(false);

  constructor() {
    const overlays = inject(Overlays);
    overlays.openDelay = 0;
    overlays.closeDelay = 0;
  }
}
