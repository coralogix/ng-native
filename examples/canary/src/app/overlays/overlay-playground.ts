import { Component, computed, inject, signal } from '@angular/core';
import {
  Overlays,
  PopoverTrigger,
  Pressable,
  ScrollView,
  Text,
  TooltipTrigger,
  View,
  type FloatingPlacement,
} from '@ng-native/components';
import { NativeHeader } from '@ng-native/router';

/** Each option the triggers and the outlet take, and the values a tap cycles through. */
const CONTROLS = {
  side: ['top', 'right', 'bottom', 'left'],
  align: ['center', 'start', 'end'],
  sideOffset: [8, 0, 4, 16, 32],
  alignOffset: [0, 8, 24, -8],
  avoidCollisions: [true, false],
  collisionPadding: [8, 0, 24, 'top 48'],
  arrowPadding: [6, 0, 12, 24],
  arrowSize: [14, 10, 20],
  fallbackPlacements: ['default', 'left, right', 'bottom-start, top-end'],
  fallbackAxisSideDirection: ['none', 'start', 'end'],
  fallbackStrategy: ['bestFit', 'initialPlacement'],
  flipAlignment: [true, false],
  position: ['center', 'top edge', 'bottom edge', 'left edge', 'right edge', 'top-left corner'],
  text: ['short', 'long'],
  tooltipOpenDelay: ['outlet', 0, 1000],
  tooltipDisabled: [false, true],
  tooltipDisableHoverableContent: [false, true],
  tooltipData: ['shortcut', 'none'],
  openDelay: [500, 0, 1500],
  skipDelay: [300, 0, 1000],
  closeDelay: [100, 0, 1000],
  popoverHideWhenDetached: [false, true],
} as const;

type Key = keyof typeof CONTROLS;
type Values = { -readonly [K in Key]: (typeof CONTROLS)[K][number] };

const KEYS = Object.keys(CONTROLS) as Key[];
const GROUPS: { title: string; keys: Key[] }[] = [
  { title: 'Placement, both triggers', keys: KEYS.slice(0, 12) },
  { title: 'Where the trigger is', keys: ['position', 'text'] },
  { title: 'Tooltip', keys: KEYS.slice(14, 18) },
  { title: 'Outlet timing', keys: ['openDelay', 'skipDelay', 'closeDelay'] },
  { title: 'Popover', keys: ['popoverHideWhenDetached'] },
];

const SPOTS: Record<Values['position'], Record<string, string>> = {
  center: { left: '50%', top: '50%', marginLeft: '-40px', marginTop: '-18px' },
  'top edge': { left: '50%', top: '0px', marginLeft: '-40px' },
  'bottom edge': { left: '50%', bottom: '0px', marginLeft: '-40px' },
  'left edge': { left: '0px', top: '50%', marginTop: '-18px' },
  'right edge': { right: '0px', top: '50%', marginTop: '-18px' },
  'top-left corner': { left: '0px', top: '0px' },
};

/**
 * Every option of `tooltipTrigger`, `popoverTrigger` and `<overlay-outlet>` on one screen, each a
 * chip a tap cycles. A finger opens no tooltip, so on a phone "Show tooltip" opens it from code; with
 * a mouse, hover the trigger. Change an option while one is open to watch it placed again.
 */
@Component({
  selector: 'x-overlay-playground',
  imports: [NativeHeader, PopoverTrigger, Pressable, ScrollView, Text, TooltipTrigger, View],
  template: `
    <native-header title="Overlay options" />
    <scroll-view class="screen" [contentContainerStyle]="content">
      <text class="hint">
        Tap a chip to cycle its value. Scroll the page with one open: a tooltip closes, a popover
        follows its trigger.
      </text>
      <view class="stage">
        <pressable
          #tip="tooltipTrigger"
          testID="playground-trigger"
          class="trigger"
          accessibilityRole="button"
          [style]="spot()"
          [tooltipTrigger]="text()"
          [tooltipData]="data()"
          [tooltipDisabled]="v().tooltipDisabled"
          [tooltipOpenDelay]="v().tooltipOpenDelay === 'outlet' ? undefined : v().tooltipOpenDelay"
          [tooltipDisableHoverableContent]="v().tooltipDisableHoverableContent"
          [tooltipSide]="v().side"
          [tooltipAlign]="v().align"
          [tooltipSideOffset]="v().sideOffset"
          [tooltipAlignOffset]="v().alignOffset"
          [tooltipAvoidCollisions]="v().avoidCollisions"
          [tooltipCollisionPadding]="padding()"
          [tooltipArrowPadding]="v().arrowPadding"
          [tooltipArrowSize]="v().arrowSize"
          [tooltipFallbackPlacements]="fallbacks()"
          [tooltipFallbackAxisSideDirection]="v().fallbackAxisSideDirection"
          [tooltipFallbackStrategy]="v().fallbackStrategy"
          [tooltipFlipAlignment]="v().flipAlignment"
          [popoverTrigger]="card"
          [(popoverOpen)]="popoverOpen"
          [popoverHideWhenDetached]="v().popoverHideWhenDetached"
          [popoverSide]="v().side"
          [popoverAlign]="v().align"
          [popoverSideOffset]="v().sideOffset"
          [popoverAlignOffset]="v().alignOffset"
          [popoverAvoidCollisions]="v().avoidCollisions"
          [popoverCollisionPadding]="padding()"
          [popoverFallbackPlacements]="fallbacks()"
          [popoverFallbackAxisSideDirection]="v().fallbackAxisSideDirection"
          [popoverFallbackStrategy]="v().fallbackStrategy"
          [popoverFlipAlignment]="v().flipAlignment"
        >
          <text class="trigger-label">Trigger</text>
        </pressable>
      </view>
      <view class="row">
        <pressable class="action" accessibilityRole="button" (press)="tip.show()">
          <text class="action-label">Show tooltip</text>
        </pressable>
        <pressable class="action" accessibilityRole="button" (press)="tip.hide()">
          <text class="action-label">Hide tooltip</text>
        </pressable>
        <pressable
          class="action"
          accessibilityRole="button"
          (press)="popoverOpen.set(!popoverOpen())"
        >
          <text class="action-label"
            >{{ popoverOpen() ? 'Close' : 'Open' }} popover from the app</text
          >
        </pressable>
      </view>
      <text class="hint">Tap the trigger itself to toggle the popover.</text>
      @for (group of groups; track group.title) {
        <text class="group">{{ group.title }}</text>
        <view class="row">
          @for (key of group.keys; track key) {
            <pressable class="chip" accessibilityRole="button" (press)="cycle(key)">
              <text class="chip-name">{{ key }}</text>
              <text class="chip-value">{{ v()[key] }}</text>
            </pressable>
          }
        </view>
      }
      <pressable class="action" accessibilityRole="button" (press)="reset()">
        <text class="action-label">Reset every option</text>
      </pressable>
      <view style="height: 600px"></view>
    </scroll-view>
    <ng-template #card let-close let-side="side">
      <view class="card popover" accessibilityLabel="Popover">
        <text class="popover-title">A popover, on its {{ side }}</text>
        <text>It closes on a press outside it, Escape, or the button.</text>
        <pressable class="action" accessibilityRole="button" (press)="close()">
          <text class="action-label">Done</text>
        </pressable>
      </view>
    </ng-template>
  `,
  styles: `
    .hint {
      font-size: 13px;
      opacity: 0.7;
    }
    .stage {
      height: 280px;
      border-radius: 12px;
      border-width: 1px;
      border-color: rgba(127, 127, 127, 0.4);
      border-style: dashed;
    }
    .trigger {
      position: absolute;
      width: 80px;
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
    .row {
      flex-direction: row;
      flex-wrap: wrap;
      gap: 8px;
    }
    .action {
      padding: 8px 12px;
      border-radius: 8px;
      background-color: #555a66;
    }
    .group {
      font-size: 15px;
      font-weight: 600;
      margin-top: 8px;
    }
    .chip {
      padding: 6px 10px;
      border-radius: 8px;
      background-color: rgba(127, 127, 127, 0.18);
    }
    .chip-name {
      font-size: 11px;
      opacity: 0.7;
    }
    .chip-value {
      font-size: 14px;
      font-weight: 600;
    }
    .popover {
      width: 240px;
      padding: 16px;
      gap: 10px;
      border-radius: 12px;
    }
    .popover-title {
      font-weight: 600;
    }
  `,
})
export class OverlayPlayground {
  private readonly overlays = inject(Overlays);
  protected readonly content = { padding: 16, gap: 12 };
  protected readonly groups = GROUPS;
  protected readonly popoverOpen = signal(false);
  protected readonly v = signal(this.defaults());

  protected readonly spot = computed(() => SPOTS[this.v().position]);
  protected readonly text = computed(() =>
    this.v().text === 'short'
      ? 'A tooltip'
      : 'A long tooltip that wraps against availableWidth, the room the outlet leaves inside the safe area',
  );
  protected readonly data = computed(() => ({
    keys: this.v().tooltipData === 'shortcut' ? '⌘K' : null,
    arrowSize: this.v().arrowSize,
  }));
  protected readonly padding = computed(() => {
    const pad = this.v().collisionPadding;
    return pad === 'top 48' ? { top: 48 } : pad;
  });
  protected readonly fallbacks = computed(() => {
    const value = this.v().fallbackPlacements;
    return value === 'default' ? undefined : (value.split(', ') as FloatingPlacement[]);
  });

  constructor() {
    this.applyTiming();
  }

  protected cycle(key: Key): void {
    const values = CONTROLS[key] as readonly unknown[];
    const next = values[(values.indexOf(this.v()[key]) + 1) % values.length];
    this.v.update((v) => ({ ...v, [key]: next }));
    this.applyTiming();
  }

  protected reset(): void {
    this.v.set(this.defaults());
    this.applyTiming();
  }

  private defaults(): Values {
    return Object.fromEntries(KEYS.map((key) => [key, CONTROLS[key][0]])) as Values;
  }

  /** The outlet's timing lives on the service the outlet writes to: set here for this screen. */
  private applyTiming(): void {
    const { openDelay, skipDelay, closeDelay } = this.v();
    Object.assign(this.overlays, { openDelay, skipDelay, closeDelay });
  }
}
