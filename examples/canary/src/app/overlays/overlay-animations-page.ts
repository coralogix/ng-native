import { Component, signal, viewChild } from '@angular/core';
import {
  PopoverTrigger,
  Pressable,
  ScrollView,
  Text,
  TooltipTrigger,
  View,
  type FloatingSide,
} from '@ng-native/components';
import { NativeHeader } from '@ng-native/router';
import { TooltipBubble } from './tooltip-bubble.ts';

const SIDES: readonly FloatingSide[] = ['top', 'right', 'bottom', 'left'];
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Tooltips that fade and scale in and out, and popovers that slide in from the side they open on,
 * animated by the `state` and `side` the outlet gives their templates. Each case is a button, so a
 * phone with no pointer reaches it too: opening and closing, opening again part way out, moving
 * from one tooltip straight to another, and moving the trigger while open. "Slow" makes every
 * animation four times longer, to watch it.
 */
@Component({
  selector: 'x-overlay-animations-demo',
  exportAs: 'demo',
  imports: [PopoverTrigger, Pressable, Text, TooltipBubble, TooltipTrigger, View],
  template: `
    <view class="demo">
      <pressable class="action" testID="play" accessibilityRole="button" (press)="play()">
        <text class="action-label">Play every case</text>
      </pressable>
      <pressable
        class="action"
        accessibilityRole="button"
        testID="speed"
        (press)="slow.set(!slow())"
      >
        <text class="action-label">Speed: {{ slow() ? 'slow' : 'normal' }}</text>
      </pressable>
      <text class="step" testID="step">Step: {{ step() }}</text>
      <text class="group">Tooltip: fade and scale</text>
      <view class="row">
        <pressable
          #a="tooltipTrigger"
          class="trigger"
          testID="tip-a"
          accessibilityRole="button"
          tooltipTrigger="First tooltip"
          [tooltipData]="{ motion: slow() ? 'slow' : 'normal' }"
          [tooltipSideOffset]="4"
          [tooltipArrowSize]="14"
          [tooltipArrowPadding]="6"
        >
          <text class="trigger-label">A</text>
        </pressable>
        <pressable
          #b="tooltipTrigger"
          class="trigger"
          testID="tip-b"
          accessibilityRole="button"
          tooltipTrigger="Second tooltip"
          [tooltipData]="{ motion: slow() ? 'slow' : 'normal' }"
          [tooltipSideOffset]="4"
          [tooltipArrowSize]="14"
          [tooltipArrowPadding]="6"
        >
          <text class="trigger-label">B</text>
        </pressable>
      </view>
      <view class="row">
        <pressable class="action" testID="show-a" accessibilityRole="button" (press)="a.show()">
          <text class="action-label">Show A</text>
        </pressable>
        <pressable class="action" testID="hide-a" accessibilityRole="button" (press)="a.hide()">
          <text class="action-label">Hide A</text>
        </pressable>
        <pressable
          class="action"
          testID="a-to-b"
          accessibilityRole="button"
          (press)="a.hide(); b.show()"
        >
          <text class="action-label">Hide A, show B</text>
        </pressable>
        <pressable class="action" testID="hide-b" accessibilityRole="button" (press)="b.hide()">
          <text class="action-label">Hide B</text>
        </pressable>
      </view>
      <text class="group">Popover: slide in from its side</text>
      <view class="stage">
        @for (side of sides; track side) {
          <pressable
            [class]="'trigger at-' + side"
            [testID]="'pop-' + side"
            accessibilityRole="button"
            [style.margin-left.px]="moved() ? 24 : 0"
            [style.margin-top.px]="moved() ? 24 : 0"
            [popoverTrigger]="card"
            [popoverOpen]="open() === side"
            (popoverOpenChange)="open.set($event ? side : null)"
            [popoverSide]="side"
            [popoverSideOffset]="4"
            [popoverArrowSize]="14"
            [popoverArrowPadding]="6"
          >
            <text class="trigger-label">{{ side }}</text>
          </pressable>
        }
      </view>
      <text class="hint">
        Move shifts the trigger while the popover is open. Re-open closes it and opens it again part
        way out.
      </text>
    </view>
    <ng-template
      #card
      let-close
      let-state="state"
      let-side="side"
      let-arrow="arrow"
      let-availableWidth="availableWidth"
    >
      <view class="pop" [class.slow]="slow()" [attr.data-state]="state" [attr.data-side]="side">
        <x-tooltip-bubble
          [text]="'From ' + side"
          [side]="side"
          [arrow]="arrow"
          [availableWidth]="availableWidth"
        >
          <view class="actions">
            <pressable
              class="small"
              testID="move"
              accessibilityRole="button"
              (press)="moved.set(!moved())"
            >
              <text class="action-label">Move</text>
            </pressable>
            <pressable class="small" testID="reopen" accessibilityRole="button" (press)="reopen()">
              <text class="action-label">Re-open</text>
            </pressable>
            <pressable class="small" testID="close" accessibilityRole="button" (press)="close()">
              <text class="action-label">Close</text>
            </pressable>
          </view>
        </x-tooltip-bubble>
      </view>
    </ng-template>
  `,
  styles: `
    .demo {
      gap: 12px;
    }
    .step {
      color: #3366cc;
      font-size: 15px;
      font-weight: 600;
    }
    .group {
      font-size: 15px;
      font-weight: 600;
      margin-top: 8px;
    }
    .hint {
      font-size: 13px;
      opacity: 0.7;
    }
    .row {
      flex-direction: row;
      flex-wrap: wrap;
      gap: 8px;
    }
    .trigger {
      width: 72px;
      height: 36px;
      border-radius: 8px;
      background-color: #3366cc;
      align-items: center;
      justify-content: center;
    }
    .trigger-label,
    .action-label {
      color: white;
      font-size: 13px;
    }
    .action {
      padding: 8px 12px;
      border-radius: 8px;
      background-color: #555a66;
    }
    .stage {
      height: 300px;
      border-radius: 12px;
      border-width: 1px;
      border-color: rgba(127, 127, 127, 0.4);
      border-style: dashed;
    }
    .at-top,
    .at-right,
    .at-bottom,
    .at-left {
      position: absolute;
    }
    .at-top {
      left: 50%;
      top: 240px;
      margin-left: -36px;
    }
    .at-bottom {
      left: 50%;
      top: 16px;
      margin-left: -36px;
    }
    .at-right {
      left: 8px;
      top: 132px;
    }
    .at-left {
      right: 8px;
      top: 132px;
    }
    .actions {
      gap: 6px;
    }
    .small {
      padding: 4px 10px;
      border-radius: 6px;
      background-color: #3366cc;
    }

    /* Slides in from the trigger and fades, and back out as it closes. */
    .pop {
      transition-property: opacity, transform;
      transition-duration: 200ms;
      transition-timing-function: ease-out;
    }
    .pop[data-side='top'],
    .pop[data-side='bottom'] {
      transform: translateY(0px);
    }
    .pop[data-side='left'],
    .pop[data-side='right'] {
      transform: translateX(0px);
    }
    .pop[data-state='closed'] {
      opacity: 0;
      transition-duration: 150ms;
      transition-timing-function: ease-in;
    }
    @media (prefers-reduced-motion: no-preference) {
      .pop[data-state='closed'][data-side='top'] {
        transform: translateY(8px);
      }
      .pop[data-state='closed'][data-side='bottom'] {
        transform: translateY(-8px);
      }
      .pop[data-state='closed'][data-side='left'] {
        transform: translateX(8px);
      }
      .pop[data-state='closed'][data-side='right'] {
        transform: translateX(-8px);
      }
    }
    .pop.slow {
      transition-duration: 800ms;
    }
    .pop.slow[data-state='closed'] {
      transition-duration: 600ms;
    }
  `,
})
export class OverlayAnimationsDemo {
  protected readonly sides = SIDES;
  readonly slow = signal(false);
  /** The side whose popover is open. */
  readonly open = signal<FloatingSide | null>(null);
  readonly moved = signal(false);
  /** What a scripted run is doing, shown at the top to find it in a recording. */
  readonly step = signal('');
  readonly a = viewChild.required<TooltipTrigger>('a');
  readonly b = viewChild.required<TooltipTrigger>('b');

  /**
   * Every case in turn, its name shown at the top: a pause at rest, the step, then `watch` for as
   * long as it moves. A recording of a run shows each case once; a device test reads the frames.
   */
  async play(watch: (name: string, ms: number) => Promise<void> = (_, ms) => pause(ms)) {
    const step = async (name: string, act: () => void, ms = 700) => {
      this.step.set(name);
      await pause(400);
      act();
      await watch(name, ms);
    };
    await step('tooltip in', () => this.a().show());
    await step('tooltip out', () => this.a().hide());
    for (const side of SIDES) {
      await step(`popover ${side} in`, () => this.open.set(side));
      await step(`popover ${side} out`, () => this.open.set(null));
    }
    await step('reopen: open', () => this.open.set('bottom'));
    await step('reopen: close, open again part way', () => this.reopen(), 900);
    await step('reopen: close', () => this.open.set(null));
    await step('skip: show A', () => this.a().show());
    await step('skip: hide A, show B', () => {
      this.a().hide();
      this.b().show();
    });
    await step('skip: hide B', () => this.b().hide());
    await step('replace: open', () => this.open.set('bottom'));
    await step('replace: move trigger', () => this.moved.set(true));
    await step('replace: move back', () => this.moved.set(false));
    await step('replace: close', () => this.open.set(null));
    this.step.set('done');
  }

  /** Close the open popover and open it again while it is still animating out. */
  reopen(): void {
    const side = this.open();
    this.open.set(null);
    setTimeout(() => this.open.set(side), this.slow() ? 250 : 60);
  }
}

/** The demo as a screen of the canary. */
@Component({
  selector: 'x-overlay-animations',
  imports: [NativeHeader, OverlayAnimationsDemo, ScrollView],
  template: `
    <native-header title="Overlay animations" />
    <scroll-view class="screen" [contentContainerStyle]="{ padding: 16 }">
      <x-overlay-animations-demo />
    </scroll-view>
  `,
})
export class OverlayAnimationsPage {}
