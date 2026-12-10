import {
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  Injectable,
  TemplateRef,
  afterRenderEffect,
  contentChild,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { HostEngine, isTouchPointer, type HostNode, type WindowFrame } from '@ng-native/fabric';
import { TemplateSlot } from './template-slot.ts';
import { View } from './view.ts';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

/** What a `<tooltip-outlet>`'s template is given: the text as `let-text`, `let-side` and `let-arrow`. */
export interface TooltipContext {
  $implicit: string;
  /** The side the bubble settled on, after any flip, for the app's CSS to point an arrow. */
  side: TooltipSide;
  /**
   * How far the trigger's centre is from the bubble's centre along the side it is on, in px: 0
   * when centred, and the shift when the bubble was kept inside the window. An arrow centred on
   * the bubble with flexbox and moved by this points at the trigger.
   */
  arrow: number;
}

/** The one tooltip open at a time, and the clock that decides when the next one opens. */
@Injectable({ providedIn: 'root' })
export class Tooltips {
  readonly open = signal<TooltipTrigger | null>(null);
  openDelay = 500;
  skipDelay = 300;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: TooltipTrigger | null = null;
  private closedAt = -Infinity;

  /** A pointer came to rest: open after the delay, or at once if one was open or just closed. */
  hover(trigger: TooltipTrigger): void {
    if (this.open() || Date.now() - this.closedAt < this.skipDelay) return this.show(trigger);
    this.cancel();
    this.pending = trigger;
    this.timer = setTimeout(() => this.show(trigger), this.openDelay);
  }

  show(trigger: TooltipTrigger): void {
    this.cancel();
    this.open.set(trigger);
  }

  hide(trigger: TooltipTrigger): void {
    if (this.pending === trigger) this.cancel();
    if (this.open() !== trigger) return;
    this.open.set(null);
    this.closedAt = Date.now();
  }

  private cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending = null;
  }
}

/**
 * An app-drawn tooltip on an element: `tooltipTrigger="Hide the sidebar"`, drawn by the app's
 * `<tooltip-outlet>`. It opens after the outlet's delay on hover, at once on a focus the keyboard
 * moved, and closes on leave, blur or a press. The text is the element's accessibility hint.
 *
 * The `tooltip` prop is the other tooltip: AppKit's, in the system's look.
 */
@Directive({ selector: '[tooltipTrigger]' })
export class TooltipTrigger {
  readonly tooltipTrigger = input.required<string>();
  /** The side to open on. The outlet flips it when there is no room there. */
  readonly tooltipSide = input<TooltipSide>('top');

  readonly node = inject(ElementRef).nativeElement as HostNode;
  private readonly engine = inject(HostEngine);
  private readonly tooltips = inject(Tooltips);

  constructor() {
    effect(() =>
      this.engine.setProp(this.node, 'accessibilityHint', this.tooltipTrigger() || null),
    );
    const on = (type: string, listener: (event: unknown) => void) =>
      this.engine.setEventListener(this.node, type, listener);
    const stops = [
      on('topPointerEnter', (event) => isTouchPointer(event) || this.tooltips.hover(this)),
      on('topPointerLeave', (event) => isTouchPointer(event) || this.tooltips.hide(this)),
      // Only a focus a key moved: a click focuses too, and the pointer already hovered.
      on('topFocus', (event) => {
        if ((event as { nativeEvent?: { focusVisible?: unknown } }).nativeEvent?.focusVisible) {
          this.tooltips.show(this);
        }
      }),
      on('topBlur', () => this.tooltips.hide(this)),
      on('topTouchStart', () => this.tooltips.hide(this)),
    ];
    inject(DestroyRef).onDestroy(() => {
      for (const stop of stops) stop();
      this.tooltips.hide(this);
    });
  }
}

/**
 * Where tooltips are drawn: once, last in the app's root, so a bubble draws over everything.
 * Its template is the bubble, styled by the app's CSS; a margin on it is the gap to the trigger.
 *
 *     <tooltip-outlet>
 *       <ng-template let-text let-side="side" let-arrow="arrow">
 *         <view class="tip" [attr.data-side]="side">
 *           <view class="arrow" [style.left.px]="arrow"></view>
 *           <view class="pill"><text>{{ text }}</text></view>
 *         </view>
 *       </ng-template>
 *     </tooltip-outlet>
 */
@Component({
  selector: 'tooltip-outlet',
  imports: [TemplateSlot, View],
  template: `
    @if (tooltips.open(); as trigger) {
      <view
        #bubble
        class="bubble"
        [style.left.px]="place()?.left ?? 0"
        [style.top.px]="place()?.top ?? 0"
        [style.opacity]="place() ? 1 : 0"
      >
        <ng-container
          [templateSlot]="template()"
          [templateSlotContext]="{
            $implicit: trigger.tooltipTrigger(),
            side: place()?.side ?? trigger.tooltipSide(),
            arrow: place()?.arrow ?? 0,
          }"
        />
      </view>
    }
  `,
  styles: `
    :host {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      pointer-events: none;
    }
    .bubble {
      position: absolute;
    }
  `,
})
export class TooltipOutlet {
  /** How long a pointer rests on a trigger before its tooltip opens, in ms. */
  readonly openDelay = input(500);
  /** How soon after one closes the next opens with no delay, in ms. */
  readonly skipDelay = input(300);

  protected readonly tooltips = inject(Tooltips);
  protected readonly template = contentChild.required<TemplateRef<TooltipContext>>(TemplateRef);
  protected readonly place = signal<Placement | null>(null);
  private readonly bubble = viewChild('bubble', { read: ElementRef });
  private readonly node = inject(ElementRef).nativeElement as HostNode;
  private readonly engine = inject(HostEngine);

  constructor() {
    effect(() => {
      this.tooltips.openDelay = this.openDelay();
      this.tooltips.skipDelay = this.skipDelay();
    });
    afterRenderEffect(() => {
      const trigger = this.tooltips.open();
      const wrapper = this.bubble()?.nativeElement as HostNode | undefined;
      untracked(() => this.place.set(trigger && wrapper ? this.measure(trigger, wrapper) : null));
    });
  }

  // ponytail: placed once as it opens; a bubble whose text changes while open keeps its first size.
  // The wrapper, not the template's view, so a margin on the bubble stays centred on the trigger.
  private measure(trigger: TooltipTrigger, wrapper: HostNode): Placement | null {
    let window: WindowFrame | undefined;
    let anchor: WindowFrame | undefined;
    let own: WindowFrame | undefined;
    this.engine.measure(this.node, (frame) => (window = frame));
    this.engine.measure(trigger.node, (frame) => (anchor = frame));
    this.engine.measure(wrapper, (frame) => (own = frame));
    if (!window || !anchor || !own) return null;
    return placeTooltip(trigger.tooltipSide(), anchor, own, window);
  }
}

interface Placement {
  side: TooltipSide;
  /** In the outlet's coordinates. */
  left: number;
  top: number;
  /** The trigger's centre less the bubble's, along the side it is on. */
  arrow: number;
}

const OPPOSITE: Record<TooltipSide, TooltipSide> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

/**
 * The bubble on `side` of the trigger, centred on it, flipped to the opposite side when only that
 * one has room, and kept inside the window along the other axis.
 */
export function placeTooltip(
  side: TooltipSide,
  trigger: WindowFrame,
  bubble: Pick<WindowFrame, 'width' | 'height'>,
  window: WindowFrame,
): Placement {
  const { width, height } = bubble;
  const at = (s: TooltipSide) => ({
    left:
      s === 'left'
        ? trigger.x - width
        : s === 'right'
          ? trigger.x + trigger.width
          : trigger.x + (trigger.width - width) / 2,
    top:
      s === 'top'
        ? trigger.y - height
        : s === 'bottom'
          ? trigger.y + trigger.height
          : trigger.y + (trigger.height - height) / 2,
  });
  const fits = (s: TooltipSide) => {
    const { left, top } = at(s);
    return s === 'top' || s === 'bottom'
      ? top >= window.y && top + height <= window.y + window.height
      : left >= window.x && left + width <= window.x + window.width;
  };
  const settled = !fits(side) && fits(OPPOSITE[side]) ? OPPOSITE[side] : side;
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
  const want = at(settled);
  const left = clamp(want.left, window.x, window.x + window.width - width);
  const top = clamp(want.top, window.y, window.y + window.height - height);
  const across = settled === 'top' || settled === 'bottom';
  return {
    side: settled,
    left: left - window.x,
    top: top - window.y,
    arrow: across
      ? trigger.x + trigger.width / 2 - (left + width / 2)
      : trigger.y + trigger.height / 2 - (top + height / 2),
  };
}
