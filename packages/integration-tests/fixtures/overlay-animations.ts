import { Component, inject, signal } from '@angular/core';
import { OverlayTooltip, Overlays } from '../../components/src/overlays.ts';
import { PopoverTrigger } from '../../components/src/popover-trigger.ts';
import { Pressable } from '../../components/src/pressable.ts';
import { Text } from '../../components/src/text.ts';
import { TooltipTrigger } from '../../components/src/tooltip-trigger.ts';
import { View } from '../../components/src/view.ts';
import type { FloatingSide } from '../../components/src/place-floating.ts';

/**
 * Overlays whose templates animate in and out: a popover that fades on a transition its `state`
 * starts, one that plays keyframes, one that leaves with Angular's `animate.leave`, and tooltips
 * that fade.
 */
@Component({
  selector: 'x-overlay-animations',
  imports: [OverlayTooltip, PopoverTrigger, Pressable, Text, TooltipTrigger, View],
  template: `
    <pressable nativeID="p" testID="p" [popoverTrigger]="fading" [popoverSide]="side()">
      <text>Open</text>
    </pressable>
    <pressable nativeID="k" testID="k" [popoverTrigger]="playing"></pressable>
    <pressable nativeID="l" testID="l" [popoverTrigger]="leaving"></pressable>
    <view nativeID="a" testID="a" tooltipTrigger="First"></view>
    <view nativeID="b" testID="b" tooltipTrigger="Second"></view>
    <ng-template #fading let-state="state" let-side="side" let-align="align">
      <view
        testID="card"
        class="card"
        [attr.data-state]="state"
        [attr.data-side]="side"
        [attr.data-align]="align"
      >
        <pressable testID="done"><text>Done</text></pressable>
        <text testID="card-state">{{ state }} {{ side }} {{ align }}</text>
      </view>
    </ng-template>
    <ng-template #playing let-state="state">
      <view testID="sheet" class="sheet" [attr.data-state]="state">
        <view class="spinner"></view>
      </view>
    </ng-template>
    <ng-template #leaving>
      <view testID="leaf" class="leaf" animate.leave="going"></view>
    </ng-template>
    <ng-template overlayTooltip let-text let-state="state">
      <view class="tip" [attr.data-state]="state" [testID]="'tip-' + text"></view>
    </ng-template>
  `,
  styles: `
    .card {
      opacity: 0;
      transition: opacity 200ms linear;
    }
    .card[data-state='open'] {
      opacity: 1;
    }
    @keyframes in {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
    @keyframes out {
      from {
        opacity: 1;
      }
      to {
        opacity: 0;
      }
    }
    .sheet {
      opacity: 1;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    .spinner {
      animation: spin 1s linear infinite;
    }
    .sheet[data-state='open'] {
      animation: in 200ms linear;
    }
    .sheet[data-state='closed'] {
      opacity: 0;
      animation: out 200ms linear;
    }
    .leaf {
      opacity: 1;
      transition: opacity 200ms linear;
    }
    .leaf.going {
      opacity: 0;
    }
    .tip {
      opacity: 0;
      transition: opacity 100ms linear;
    }
    .tip[data-state='open'] {
      opacity: 1;
    }
  `,
})
export class OverlayAnimationsFixture {
  constructor() {
    const overlays = inject(Overlays);
    overlays.openDelay = 0;
    overlays.skipDelay = 300;
    overlays.closeDelay = 0;
  }

  readonly side = signal<FloatingSide>('bottom');
}
