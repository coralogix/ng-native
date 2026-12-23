import {
  DestroyRef,
  Directive,
  ElementRef,
  Injector,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  model,
  numberAttribute,
  signal,
  untracked,
  type OnChanges,
  type SimpleChanges,
  type TemplateRef,
} from '@angular/core';
import { HostEngine, isTextInputView, viewNameOf, type HostNode } from '@ng-native/fabric';
import { ControlledModel } from './controlled-model.ts';
import {
  Overlays,
  within,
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
import { padding } from './tooltip-trigger.ts';
import { contributeAccessibility } from './view-base.ts';

/** What a popover's template is given: `let-close` closes it. */
export interface PopoverContext extends OverlayPlacementContext {
  $implicit: () => void;
  close: () => void;
}

/**
 * A popover the app draws, opened by a press on a `<pressable>`: `[popoverTrigger]="filters"`, with
 * the content as an `<ng-template #filters let-close>`, drawn over the window it is in. A press
 * toggles it; a press outside it and the trigger, Escape and `close()` close it. It moves a
 * screen reader to its content as it opens, and a text field in it gets the keyboard, and gives
 * both back to the trigger as it closes. The trigger says whether it is expanded.
 *
 * `[(popoverOpen)]` opens and closes it from the app; bound one way, the app decides.
 */
/** How far a finger may move between going down and lifting and still be a press, in points. */
const TAP_SLOP = 10;

interface Point {
  x: number;
  y: number;
}

/** A touch event as the root hears it: what it started on, and where the finger is. */
interface TouchEvent {
  target?: HostNode | null;
  nativeEvent?: { pageX?: number; pageY?: number };
}

const pointOf = (event: TouchEvent): Point => ({
  x: event.nativeEvent?.pageX ?? 0,
  y: event.nativeEvent?.pageY ?? 0,
});

@Directive({
  selector: '[popoverTrigger]',
  exportAs: 'popoverTrigger',
  host: { '(press)': 'toggle()' },
})
export class PopoverTrigger implements OnChanges {
  /** The popover's content, an `<ng-template>`. */
  readonly popoverTrigger = input.required<TemplateRef<PopoverContext>>();
  /** Whether it is open. Bound, the app decides; a press, Escape or `close` only asks. */
  readonly popoverOpen = model(false);
  /** Hide it while the trigger is scrolled out of the scroll view it is in. */
  readonly popoverHideWhenDetached = input(false, { transform: booleanAttribute });

  /** The side of the trigger it opens on, flipped when there is no room there. */
  readonly popoverSide = input<FloatingSide>('bottom');
  /** Where along that side: `start`, `center` or `end`. */
  readonly popoverAlign = input<FloatingAlign>('center');
  /** The gap to the trigger, in px. */
  readonly popoverSideOffset = input(0, { transform: numberAttribute });
  /** A shift inward from a `start` or `end` alignment, in px. */
  readonly popoverAlignOffset = input(0, { transform: numberAttribute });
  /** Flip and shift to stay inside the window's safe area; false leaves it where it was put. */
  readonly popoverAvoidCollisions = input(true, { transform: booleanAttribute });
  /** Room kept free inside the safe area, in px, on every side or per side (`{ top: 8 }`). */
  readonly popoverCollisionPadding = input<PlaceFloatingOptions['collisionPadding'], unknown>(0, {
    transform: padding,
  });
  /** How close `arrow` may bring an arrow to the ends, in px. */
  readonly popoverArrowPadding = input(0, { transform: numberAttribute });
  /** The arrow's length along the edge, in px, so `arrow` keeps it whole. */
  readonly popoverArrowSize = input(0, { transform: numberAttribute });
  /** The placements tried in order when the asked one overflows, such as `['left', 'right-start']`. */
  readonly popoverFallbackPlacements = input<readonly FloatingPlacement[] | undefined>();
  /** Then try the perpendicular sides, `start` (left or top) or `end` first. */
  readonly popoverFallbackAxisSideDirection = input<'none' | 'start' | 'end'>('none');
  /** When nothing fits: the placement that overflows least, or the asked one. */
  readonly popoverFallbackStrategy = input<'bestFit' | 'initialPlacement'>('bestFit');
  /** Whether the default fallbacks try the opposite alignment too. */
  readonly popoverFlipAlignment = input(true, { transform: booleanAttribute });

  private readonly node = inject(ElementRef).nativeElement as HostNode;
  private readonly engine = inject(HostEngine);
  private readonly overlays = inject(Overlays);
  private readonly controlled = new ControlledModel(this.popoverOpen, 'popoverOpen');
  protected readonly accessibility = contributeAccessibility({
    accessibilityState: () => ({ expanded: this.popoverOpen() }),
  });

  private readonly overlay: AnchoredOverlay = {
    anchor: this.node,
    injector: inject(Injector),
    template: computed(() => this.popoverTrigger() as TemplateRef<unknown>),
    context: computed(() => {
      const close = () => this.close();
      return { $implicit: close, close };
    }),
    placement: computed((): OverlayPlacement => ({
      side: this.popoverSide(),
      align: this.popoverAlign(),
      sideOffset: this.popoverSideOffset(),
      alignOffset: this.popoverAlignOffset(),
      avoidCollisions: this.popoverAvoidCollisions(),
      collisionPadding: this.popoverCollisionPadding(),
      arrowPadding: this.popoverArrowPadding(),
      arrowSize: this.popoverArrowSize(),
      fallbackPlacements: this.popoverFallbackPlacements(),
      fallbackAxisSideDirection: this.popoverFallbackAxisSideDirection(),
      fallbackStrategy: this.popoverFallbackStrategy(),
      flipAlignment: this.popoverFlipAlignment(),
    })),
    role: 'dialog',
    interactive: computed(() => true),
    hideWhenDetached: this.popoverHideWhenDetached,
    pane: signal(null),
    dismiss: () => this.close(),
    shown: (pane) => this.focusInto(pane),
  };

  constructor() {
    let wasOpen = false;
    effect(() => {
      const open = this.popoverOpen();
      untracked(() => {
        if (open) this.overlays.open(this.overlay);
        else if (wasOpen) this.closed();
      });
      wasOpen = open;
    });
    // A press anywhere else closes it: heard at the root, where every touch arrives. A press, not a
    // touch going down, as Radix does for touch: a finger that drags, or whose touch a scroll view
    // takes over, is scrolling, and the popover follows its trigger instead of closing.
    effect((onCleanup) => {
      if (!this.popoverOpen()) return;
      let root = this.node;
      while (root.parent) root = root.parent;
      let outside: Point | null = null;
      const listen = (type: string, listener: (event: TouchEvent) => void) =>
        this.engine.setEventListener(root, type, (event) => listener(event as TouchEvent));
      const stops = [
        listen('topTouchStart', (event) => {
          const target = event.target ?? null;
          const away = !within(target, this.node) && !within(target, untracked(this.overlay.pane));
          outside = away ? pointOf(event) : null;
        }),
        listen('topTouchEnd', (event) => {
          const start = outside;
          outside = null;
          const end = pointOf(event);
          if (start && Math.hypot(end.x - start.x, end.y - start.y) < TAP_SLOP) this.close();
        }),
        listen('topTouchCancel', () => (outside = null)),
      ];
      onCleanup(() => stops.forEach((stop) => stop()));
    });
    // At once: its trigger gone, a fade would point at where it was.
    inject(DestroyRef).onDestroy(() => this.overlays.close(this.overlay, true));
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.controlled.noteChanges(changes);
  }

  toggle(): void {
    this.controlled.propose(!untracked(this.popoverOpen));
  }

  open(): void {
    if (!untracked(this.popoverOpen)) this.controlled.propose(true);
  }

  close(): void {
    if (untracked(this.popoverOpen)) this.controlled.propose(false);
  }

  /** To the first field or focusable view inside, or the popover itself. */
  private focusInto(pane: HostNode): void {
    const target = firstFocusable(pane) ?? pane;
    this.engine.focus(target);
    this.engine.focusForAccessibility(target);
  }

  /** Taken off screen: the keyboard and the screen reader go back to the trigger. */
  private closed(): void {
    const pane = this.overlay.pane();
    if (pane && within(this.engine.focusedField, pane)) this.engine.blurFocused();
    this.overlays.close(this.overlay);
    this.overlay.pane.set(null);
    this.engine.focusForAccessibility(this.node);
  }
}

function firstFocusable(node: HostNode): HostNode | null {
  for (const child of node.childList) {
    const name = viewNameOf(child as unknown as Parameters<typeof viewNameOf>[0]);
    if (child.props['focusable'] === true || isTextInputView(name)) return child;
    const inner = firstFocusable(child);
    if (inner) return inner;
  }
  return null;
}
