import {
  DestroyRef,
  Directive,
  ElementRef,
  Injectable,
  Injector,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  numberAttribute,
  signal,
  untracked,
} from '@angular/core';
import { AppState, CURRENT_WINDOW } from '@ng-native/device';
import { HostEngine, isTouchPointer, type HostNode } from '@ng-native/fabric';
import {
  Overlays,
  type AnchoredOverlay,
  type OverlayPlacement,
  type OverlayPlacementContext,
} from './overlays.ts';
import type {
  FloatingAlign,
  FloatingPlacement,
  FloatingSide,
  PlaceFloatingOptions,
} from './place-floating.ts';

/** What the tooltips' template (`overlayTooltip`) is given: the text as `let-text`, and `let-data`. */
export interface TooltipContext extends OverlayPlacementContext {
  $implicit: string;
  /** The trigger's `tooltipData`, for a template that shows more than text. */
  data: unknown;
}

/** The one tooltip open at a time, and the clock that decides when the next one opens. */
@Injectable({ providedIn: 'root' })
export class Tooltips {
  readonly open = signal<TooltipTrigger | null>(null);
  private readonly overlays = inject(Overlays);
  private opening: ReturnType<typeof setTimeout> | null = null;
  private closing: ReturnType<typeof setTimeout> | null = null;
  private pending: TooltipTrigger | null = null;
  private closedAt = -Infinity;

  constructor() {
    // The app leaving the foreground, heard as it happens: on Android the timers an effect waits
    // for stop while it is away, and it would see the app active again by then.
    const stop = inject(AppState.SOURCE).subscribe((status) => {
      const open = untracked(this.open);
      if (status !== 'active' && open) this.hide(open, true);
    });
    inject(DestroyRef).onDestroy(stop);
  }

  /** A pointer came to rest: open after the delay, or at once if one was open or just closed. */
  hover(trigger: TooltipTrigger): void {
    if (untracked(this.open) || Date.now() - this.closedAt < this.overlays.skipDelay) {
      return this.show(trigger);
    }
    this.cancelOpening();
    this.pending = trigger;
    const delay = untracked(trigger.tooltipOpenDelay) ?? this.overlays.openDelay;
    this.opening = setTimeout(() => this.show(trigger), delay);
  }

  show(trigger: TooltipTrigger): void {
    this.cancelOpening();
    this.cancelClosing();
    if (untracked(this.open) === trigger) return;
    // One tooltip at a time: another, open or still animating out, goes at once, as Radix's does.
    for (const other of untracked(this.overlays.drawn)) {
      if (other.role === 'tooltip' && other !== trigger.overlay) this.overlays.close(other, true);
    }
    this.open.set(trigger);
    this.overlays.open(trigger.overlay);
  }

  /** The pointer left the trigger or the tooltip: close, after `closeDelay` if it can move onto it. */
  leave(trigger: TooltipTrigger): void {
    if (this.pending === trigger) this.cancelOpening();
    if (untracked(this.open) !== trigger) return;
    if (!untracked(trigger.overlay.interactive)) return this.hide(trigger);
    this.cancelClosing();
    this.closing = setTimeout(() => this.hide(trigger), this.overlays.closeDelay);
  }

  /** The pointer came onto the open tooltip: it stays. */
  stay(trigger: TooltipTrigger): void {
    if (untracked(this.open) === trigger) this.cancelClosing();
  }

  /** Close it, animating out, or at once with `instant`. */
  hide(trigger: TooltipTrigger, instant = false): void {
    if (this.pending === trigger) this.cancelOpening();
    if (untracked(this.open) !== trigger) return;
    this.cancelClosing();
    this.overlays.close(trigger.overlay, instant);
    this.open.set(null);
    this.closedAt = Date.now();
  }

  private cancelOpening(): void {
    if (this.opening) clearTimeout(this.opening);
    this.opening = null;
    this.pending = null;
  }

  private cancelClosing(): void {
    if (this.closing) clearTimeout(this.closing);
    this.closing = null;
  }
}

/**
 * An app-drawn tooltip on an element: `tooltipTrigger="Hide the sidebar"`, drawn over the window in
 * the look of its `overlayTooltip` template. It opens after `Overlays.openDelay` on hover, at once on a focus the
 * keyboard moved, and closes on leave (after `closeDelay`, so the pointer can move onto it),
 * Escape, blur, a press, a scroll of a scroll view the element is in, the element being hidden or
 * removed, and its window losing focus. The text is the
 * element's accessibility hint; the tooltip never takes focus.
 *
 * The `tooltip` prop is the other tooltip: AppKit's, in the system's look.
 */
@Directive({ selector: '[tooltipTrigger]', exportAs: 'tooltipTrigger' })
export class TooltipTrigger {
  /** The text: the tooltip's `let-text`, and the element's accessibility hint. */
  readonly tooltipTrigger = input.required<string>();
  /** Given to the template as `let-data`. */
  readonly tooltipData = input<unknown>();
  /** Opens none, and closes one that is open. */
  readonly tooltipDisabled = input(false, { transform: booleanAttribute });
  /** This trigger's hover delay, over `Overlays.openDelay`. */
  readonly tooltipOpenDelay = input<number | undefined, unknown>(undefined, {
    transform: optionalNumber,
  });
  /** Close as the pointer leaves the trigger, rather than letting it move onto the tooltip. */
  readonly tooltipDisableHoverableContent = input(false, { transform: booleanAttribute });

  /** The side of the trigger it opens on, flipped when there is no room there. */
  readonly tooltipSide = input<FloatingSide>('top');
  /** Where along that side: `start`, `center` or `end`. */
  readonly tooltipAlign = input<FloatingAlign>('center');
  /** The gap to the trigger, in px. */
  readonly tooltipSideOffset = input(0, { transform: numberAttribute });
  /** A shift inward from a `start` or `end` alignment, in px. */
  readonly tooltipAlignOffset = input(0, { transform: numberAttribute });
  /** Flip and shift to stay inside the window's safe area; false leaves it where it was put. */
  readonly tooltipAvoidCollisions = input(true, { transform: booleanAttribute });
  /** Room kept free inside the safe area, in px, on every side or per side (`{ top: 8 }`). */
  readonly tooltipCollisionPadding = input<PlaceFloatingOptions['collisionPadding'], unknown>(0, {
    transform: padding,
  });
  /** How close `arrow` may bring an arrow to the ends, in px. */
  readonly tooltipArrowPadding = input(0, { transform: numberAttribute });
  /** The arrow's length along the edge, in px, so `arrow` keeps it whole. */
  readonly tooltipArrowSize = input(0, { transform: numberAttribute });
  /** The placements tried in order when the asked one overflows, such as `['left', 'right-start']`. */
  readonly tooltipFallbackPlacements = input<readonly FloatingPlacement[] | undefined>();
  /** Then try the perpendicular sides, `start` (left or top) or `end` first. */
  readonly tooltipFallbackAxisSideDirection = input<'none' | 'start' | 'end'>('none');
  /** When nothing fits: the placement that overflows least, or the asked one. */
  readonly tooltipFallbackStrategy = input<'bestFit' | 'initialPlacement'>('bestFit');
  /** Whether the default fallbacks try the opposite alignment too. */
  readonly tooltipFlipAlignment = input(true, { transform: booleanAttribute });

  readonly node = inject(ElementRef).nativeElement as HostNode;
  private readonly engine = inject(HostEngine);
  private readonly tooltips = inject(Tooltips);

  readonly overlay: AnchoredOverlay = {
    anchor: this.node,
    injector: inject(Injector),
    template: computed(() => null),
    context: computed(() => ({ $implicit: this.tooltipTrigger(), data: this.tooltipData() })),
    placement: computed((): OverlayPlacement => ({
      side: this.tooltipSide(),
      align: this.tooltipAlign(),
      sideOffset: this.tooltipSideOffset(),
      alignOffset: this.tooltipAlignOffset(),
      avoidCollisions: this.tooltipAvoidCollisions(),
      collisionPadding: this.tooltipCollisionPadding(),
      arrowPadding: this.tooltipArrowPadding(),
      arrowSize: this.tooltipArrowSize(),
      fallbackPlacements: this.tooltipFallbackPlacements(),
      fallbackAxisSideDirection: this.tooltipFallbackAxisSideDirection(),
      fallbackStrategy: this.tooltipFallbackStrategy(),
      flipAlignment: this.tooltipFlipAlignment(),
    })),
    role: 'tooltip',
    interactive: computed(() => !this.tooltipDisableHoverableContent()),
    hideWhenDetached: computed(() => false),
    pane: signal(null),
    dismiss: () => this.tooltips.hide(this),
    scrolled: () => this.tooltips.hide(this),
    // Gone at once, as Floating UI hides one whose reference is hidden: a fade would point at nothing.
    anchorHidden: () => this.tooltips.hide(this, true),
    hovered: (inside) => (inside ? this.tooltips.stay(this) : this.tooltips.leave(this)),
  };

  constructor() {
    effect(() =>
      this.engine.setProp(this.node, 'accessibilityHint', this.tooltipTrigger() || null),
    );
    effect(() => {
      if (this.tooltipDisabled()) untracked(() => this.tooltips.hide(this));
    });
    // Its window losing focus to another window or app. The app leaving the foreground is
    // `Tooltips`' to hear.
    const window = inject(CURRENT_WINDOW);
    if (window) {
      effect(() => {
        if (!window.focused()) untracked(() => this.tooltips.hide(this));
      });
    }
    const enabled = () => !untracked(this.tooltipDisabled);
    const on = (type: string, listener: (event: unknown) => void) =>
      this.engine.setEventListener(this.node, type, listener);
    const stops = [
      on('topPointerEnter', (event) => {
        if (!isTouchPointer(event) && enabled()) this.tooltips.hover(this);
      }),
      on('topPointerLeave', (event) => isTouchPointer(event) || this.tooltips.leave(this)),
      // Only a focus a key moved: a click focuses too, and the pointer already hovered.
      on('topFocus', (event) => {
        const visible = (event as { nativeEvent?: { focusVisible?: unknown } }).nativeEvent
          ?.focusVisible;
        if (visible && enabled()) this.tooltips.show(this);
      }),
      on('topBlur', () => this.tooltips.hide(this)),
      on('topTouchStart', () => this.tooltips.hide(this)),
    ];
    inject(DestroyRef).onDestroy(() => {
      for (const stop of stops) stop();
      // At once: its trigger gone, a fade would point at where it was.
      this.tooltips.hide(this, true);
    });
  }

  /** Open it now, as a keyboard focus does: for iOS and Android, where focus opens none. */
  show(): void {
    this.tooltips.show(this);
  }

  hide(): void {
    this.tooltips.hide(this);
  }
}

/** A number, or nothing, from a binding or an attribute's text. */
export function optionalNumber(value: unknown): number | undefined {
  return value === undefined || value === null || value === '' ? undefined : numberAttribute(value);
}

/** `collisionPadding`: a number, its text, or a value per side. */
export function padding(value: unknown): PlaceFloatingOptions['collisionPadding'] {
  return typeof value === 'object' && value !== null
    ? (value as PlaceFloatingOptions['collisionPadding'])
    : numberAttribute(value, 0);
}
