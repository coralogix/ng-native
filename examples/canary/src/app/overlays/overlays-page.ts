import { Component, inject, input } from '@angular/core';
import {
  PopoverTrigger,
  Pressable,
  ScrollView,
  Text,
  TooltipTrigger,
  View,
} from '@ng-native/components';
import { NativeHeader, NativeNavigation } from '@ng-native/router';
import { Toasts } from './toasts.ts';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A toast and a loading cover, raised from a screen and from a sheet over it. */
@Component({
  selector: 'x-overlays',
  imports: [NativeHeader, PopoverTrigger, Pressable, ScrollView, Text, TooltipTrigger, View],
  template: `
    <native-header [title]="sheet() ? 'Sheet' : 'Overlays'" />
    <scroll-view class="screen" [contentContainerStyle]="content">
      <pressable class="button" accessibilityRole="button" (press)="toast()">
        <text class="button-label">Show a toast</text>
      </pressable>
      <pressable class="button" accessibilityRole="button" (press)="load()">
        <text class="button-label">Load for a moment</text>
      </pressable>
      <pressable
        class="button"
        accessibilityRole="button"
        testID="tooltip-trigger"
        tooltipTrigger="Drawn by the app, placed by placeFloating"
        [tooltipSideOffset]="6"
      >
        <text class="button-label">Hover for a tooltip</text>
      </pressable>
      <pressable
        class="button"
        accessibilityRole="button"
        testID="popover-trigger"
        [popoverTrigger]="card"
        [popoverSideOffset]="8"
      >
        <text class="button-label">Open a popover</text>
      </pressable>
      <pressable class="button" accessibilityRole="button" (press)="openOptions()">
        <text class="button-label">Every tooltip and popover option</text>
      </pressable>
      <pressable class="button" accessibilityRole="button" (press)="openAnimations()">
        <text class="button-label">Tooltips and popovers that animate</text>
      </pressable>
      @if (!sheet()) {
        <pressable class="button" accessibilityRole="button" (press)="openSheet()">
          <text class="button-label">Open a sheet</text>
        </pressable>
      }
    </scroll-view>
    <ng-template #card let-close>
      <view class="card" style="width: 240px; padding: 16px; gap: 12px; border-radius: 12px">
        <text>A popover in the app's own look. It follows its button as the page scrolls.</text>
        <pressable class="button" accessibilityRole="button" (press)="close()">
          <text class="button-label">Done</text>
        </pressable>
      </view>
    </ng-template>
  `,
})
export class OverlaysPage {
  private readonly toasts = inject(Toasts);
  private readonly nav = inject(NativeNavigation);
  protected readonly content = { padding: 20, gap: 12 };
  /** From the route's data: this page, presented as a sheet over itself. */
  readonly sheet = input(false);

  protected toast(): void {
    this.toasts.show(this.sheet() ? 'Shown above the sheet' : 'Shown above the screen');
  }

  protected load(): void {
    void this.toasts.while(pause(1500)).then(() => this.toasts.show('Loaded'));
  }

  protected openOptions(): void {
    void this.nav.push('/overlays/options');
  }

  protected openAnimations(): void {
    void this.nav.push('/overlays/animations');
  }

  protected openSheet(): void {
    void this.nav.present('/overlays/sheet', { as: 'formSheet' });
  }
}
