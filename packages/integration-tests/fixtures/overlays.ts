import { Component, signal } from '@angular/core';
import { OverlayOutlet } from '../../components/src/overlay-outlet.ts';
import { PopoverTrigger } from '../../components/src/popover-trigger.ts';
import { Pressable } from '../../components/src/pressable.ts';
import { ScrollView } from '../../components/src/scroll-view.ts';
import { TextInput } from '../../components/src/text-input.ts';
import { Text } from '../../components/src/text.ts';
import { TooltipTrigger } from '../../components/src/tooltip-trigger.ts';
import { View } from '../../components/src/view.ts';
import type { FloatingAlign, FloatingSide } from '../../components/src/place-floating.ts';

@Component({
  selector: 'x-overlays',
  imports: [
    OverlayOutlet,
    PopoverTrigger,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    TooltipTrigger,
    View,
  ],
  template: `
    <scroll-view nativeID="scroller" testID="scroller">
      <view
        nativeID="a"
        testID="a"
        tooltipTrigger="Hide the sidebar"
        tooltipSide="bottom"
        [tooltipData]="{ keys: 'mod+s' }"
      ></view>
      <pressable
        nativeID="s"
        testID="s"
        [popoverTrigger]="menu"
        [popoverHideWhenDetached]="true"
      ></pressable>
    </scroll-view>
    <pressable
      nativeID="b"
      testID="b"
      [tooltipTrigger]="words()"
      [tooltipDisabled]="disabled()"
      [tooltipOpenDelay]="openDelay()"
      [tooltipDisableHoverableContent]="unhoverable()"
      [tooltipSide]="side()"
      [tooltipAlign]="align()"
      [tooltipSideOffset]="sideOffset()"
      [tooltipCollisionPadding]="padding()"
    ></pressable>
    <pressable nativeID="p" testID="p" [popoverTrigger]="menu"></pressable>
    <pressable
      nativeID="c"
      testID="c"
      [popoverTrigger]="menu"
      [popoverOpen]="controlled()"
      (popoverOpenChange)="asked.push($event)"
    ></pressable>
    <view nativeID="elsewhere" testID="elsewhere"></view>
    <ng-template #menu let-close let-side="side">
      <view nativeID="popover" testID="popover">
        @if (field()) {
          <text-input testID="field" />
        }
        <pressable testID="done" (press)="close()"><text>Done</text></pressable>
        <text testID="popover-side">{{ side }}</text>
      </view>
    </ng-template>
    <overlay-outlet nativeID="outlet" [openDelay]="40" [skipDelay]="150" [closeDelay]="30">
      <ng-template
        let-text
        let-data="data"
        let-side="side"
        let-align="align"
        let-arrow="arrow"
        let-availableWidth="availableWidth"
      >
        <view nativeID="bubble" testID="bubble">
          <text testID="words">{{ text }}</text>
          <text testID="data">{{ data?.keys }}</text>
          <text testID="side">{{ side }}</text>
          <text testID="align">{{ align }}</text>
          <text testID="arrow">{{ arrow }}</text>
          <text testID="available">{{ availableWidth }}</text>
        </view>
      </ng-template>
    </overlay-outlet>
  `,
})
export class OverlaysFixture {
  readonly words = signal('Close');
  readonly disabled = signal(false);
  readonly openDelay = signal<number | undefined>(undefined);
  readonly unhoverable = signal(false);
  readonly side = signal<FloatingSide>('top');
  readonly align = signal<FloatingAlign>('center');
  readonly sideOffset = signal(0);
  readonly padding = signal(0);
  readonly field = signal(false);
  readonly controlled = signal(false);
  readonly asked: boolean[] = [];
}
