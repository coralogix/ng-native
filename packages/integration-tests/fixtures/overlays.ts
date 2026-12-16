import { Component, inject, signal } from '@angular/core';
import { OverlayTooltip, Overlays } from '../../components/src/overlays.ts';
import { Modal } from '../../components/src/modal.ts';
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
    Modal,
    OverlayTooltip,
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
    <view testID="around" [style.display]="aroundHidden() ? 'none' : 'flex'">
      <pressable
        nativeID="h"
        testID="h"
        tooltipTrigger="Hidden soon"
        [style.display]="hidden() ? 'none' : 'flex'"
      ></pressable>
    </view>
    @if (present()) {
      <pressable nativeID="r" testID="r" tooltipTrigger="Removed soon"></pressable>
    }
    @if (dialog()) {
      <modal testID="dialog">
        <pressable nativeID="m" testID="m" tooltipTrigger="In the dialog"></pressable>
      </modal>
    }
    <ng-template #menu let-close let-side="side">
      <view nativeID="popover" testID="popover">
        @if (field()) {
          <text-input testID="field" />
        }
        <pressable testID="done" (press)="close()"><text>Done</text></pressable>
        <text testID="popover-side">{{ side }}</text>
      </view>
    </ng-template>
    <ng-template
      overlayTooltip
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
  `,
})
export class OverlaysFixture {
  constructor() {
    const overlays = inject(Overlays);
    overlays.openDelay = 40;
    overlays.skipDelay = 150;
    overlays.closeDelay = 30;
  }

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
  readonly hidden = signal(false);
  readonly aroundHidden = signal(false);
  readonly present = signal(true);
  readonly dialog = signal(false);
}
