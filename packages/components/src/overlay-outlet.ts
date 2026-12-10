import {
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  Injectable,
  TemplateRef,
  type OnInit,
  afterNextRender,
  computed,
  contentChild,
  effect,
  inject,
  input,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import { Menus, SafeArea } from '@ng-native/device';
import { HostEngine, type HostNode, type WindowFrame } from '@ng-native/fabric';
import {
  placeFloating,
  type FloatingAlign,
  type FloatingSide,
  type PlaceFloatingOptions,
} from './place-floating.ts';
import { TemplateSlot } from './template-slot.ts';
import { View } from './view.ts';

/** The placement options a trigger takes: all of `placeFloating`'s but the three frames. */
export type OverlayPlacement = Omit<PlaceFloatingOptions, 'anchor' | 'floating' | 'boundary'>;

/** What every overlay's template is given beside its own values: where it settled. */
export interface OverlayPlacementContext {
  /**
   * `open` once it is placed and a frame has been drawn, and `closed` while it is measured and
   * after it closes, for a transition or keyframes that animate it in and out. Closed, it stays
   * drawn until what that started has ended.
   */
  state: 'open' | 'closed';
  /** The side it settled on, after any flip. */
  side: FloatingSide;
  align: FloatingAlign;
  /** The anchor's centre less the overlay's along its edge, for an arrow moved by it. */
  arrow: number;
  /**
   * The room inside the boundary, for the template to cap its size. Null until it is first
   * placed, so a `max-width` bound to it is unset rather than 0 while it is measured.
   */
  availableWidth: number | null;
  availableHeight: number | null;
}

/**
 * One overlay drawn at an anchor by `<overlay-outlet>`. A behaviour such as `tooltipTrigger` or
 * `popoverTrigger` makes one and opens it with `Overlays.open`.
 */
export interface AnchoredOverlay {
  readonly anchor: HostNode;
  /** Its template, or null for the outlet's own (the tooltip's look). */
  readonly template: Signal<TemplateRef<unknown> | null>;
  /** The template's own values, beside the placement ones. */
  readonly context: Signal<object>;
  readonly placement: Signal<OverlayPlacement>;
  /** `tooltip` is hidden from screen readers, whose anchor says it; `dialog` is a dialog. */
  readonly role: 'tooltip' | 'dialog';
  /** Whether the overlay takes the pointer. */
  readonly interactive: Signal<boolean>;
  /** Hidden while the anchor is scrolled out of the scroll view it is in. */
  readonly hideWhenDetached: Signal<boolean>;
  /** The overlay's view, once drawn. */
  readonly pane: WritableSignal<HostNode | null>;
  /** Escape was pressed while this was the overlay last opened. */
  dismiss(): void;
  /** Drawn and placed for the first time. */
  shown?(pane: HostNode): void;
  /** A scroll view the anchor is in scrolled. Without it, the overlay follows the anchor. */
  scrolled?(): void;
  /** The pointer came onto the overlay, or left it. */
  hovered?(inside: boolean): void;
}

/** The overlays open now, and those drawn by `<overlay-outlet>`, in this order, the last on top. */
@Injectable({ providedIn: 'root' })
export class Overlays {
  readonly opened = signal<readonly AnchoredOverlay[]>([]);
  /** The open overlays and those closed but still animating out. */
  readonly drawn = signal<readonly AnchoredOverlay[]>([]);
  /** The outlet's tooltip timing, in ms: see `OverlayOutlet`. */
  openDelay = 500;
  skipDelay = 300;
  closeDelay = 100;
  private readonly menus = inject(Menus);
  private stopEscape: (() => void) | null = null;

  open(overlay: AnchoredOverlay): void {
    if (!untracked(this.drawn).includes(overlay)) this.drawn.update((all) => [...all, overlay]);
    if (untracked(this.opened).includes(overlay)) return;
    this.opened.update((all) => [...all, overlay]);
    // Escape closes the last one opened, as long as one is open.
    this.stopEscape ??= this.menus.addShortcut(signal('Escape'), signal(''), () =>
      untracked(this.opened).at(-1)?.dismiss(),
    );
  }

  /** Closed, it animates out; `instant` takes it away at once. */
  close(overlay: AnchoredOverlay, instant = false): void {
    if (untracked(this.opened).includes(overlay)) {
      this.opened.update((all) => all.filter((one) => one !== overlay));
      if (untracked(this.opened).length === 0) {
        this.stopEscape?.();
        this.stopEscape = null;
      }
    }
    if (instant) this.release(overlay);
  }

  /** Stop drawing one that is closed: its animation out has ended. */
  release(overlay: AnchoredOverlay): void {
    if (untracked(this.opened).includes(overlay)) return;
    this.drawn.update((all) => all.filter((one) => one !== overlay));
  }
}

/** Run `then` once the next frame has been drawn. */
function nextFrame(then: () => void): void {
  if (globalThis.requestAnimationFrame) globalThis.requestAnimationFrame(then);
  else setTimeout(then, 16);
}

/**
 * Whether a transition or keyframes that end are running on `node` or inside it. One that repeats
 * forever, a spinner, is left out: it would keep a closed overlay drawn for good.
 */
function animating(node: HostNode): boolean {
  const running = (node as { getAnimations?(): readonly Running[] }).getAnimations?.() ?? [];
  return (
    running.some((one) => one.effect?.getTiming?.().iterations !== Infinity) ||
    node.childList.some(animating)
  );
}

interface Running {
  effect?: { getTiming?(): { iterations?: number } };
}

/** Whether `node` is `ancestor` or inside it. */
export function within(node: HostNode | null, ancestor: HostNode | null): boolean {
  for (let at = node; at; at = at.parent) if (at === ancestor) return true;
  return false;
}

/** Where one overlay is: measures, places and re-places its view while it is open. */
@Directive({
  selector: '[overlayPane]',
  exportAs: 'overlayPane',
  host: {
    '[style.left.px]': 'placed()?.x ?? 0',
    '[style.top.px]': 'placed()?.y ?? 0',
    '[style.opacity]': 'visible() ? 1 : 0',
    '[class.interactive]': "visible() && state() === 'open' && overlay().interactive()",
  },
})
export class OverlayPane implements OnInit {
  readonly overlay = input.required<AnchoredOverlay>({ alias: 'overlayPane' });

  private readonly engine = inject(HostEngine);
  private readonly overlays = inject(Overlays);
  private readonly safeArea = inject(SafeArea);
  private readonly node = inject(ElementRef).nativeElement as HostNode;
  private readonly outlet = inject(OverlayOutlet).node;
  /** Where it was put, in the outlet's coordinates, and the size it was placed at. */
  protected readonly placed = signal<
    | (Omit<OverlayPlacementContext, 'state'> & {
        x: number;
        y: number;
        width: number;
        height: number;
      })
    | null
  >(null);
  /** Whether the anchor is scrolled out of a scroll view it is in. */
  private readonly detached = signal(false);
  /** Scroll views the anchor is in that have scrolled while open, checked for `detached`. */
  private readonly scrolled = new Set<HostNode>();
  protected readonly visible = computed(
    () => this.placed() !== null && !(this.detached() && this.overlay().hideWhenDetached()),
  );
  /** Placed, and a frame drawn since, so a transition its template's state starts is seen. */
  private readonly entered = signal(false);
  private readonly open = computed(() => this.overlays.opened().includes(this.overlay()));
  readonly state = computed(() => (this.open() && this.entered() ? 'open' : 'closed'));
  private gone = false;

  /** What the template is given: the overlay's own values and where it settled. */
  readonly context = computed(() => {
    const options = this.overlay().placement();
    const { side, align, arrow, availableWidth, availableHeight } = this.placed() ?? {
      side: options.side ?? 'bottom',
      align: options.align ?? 'center',
      arrow: 0,
      availableWidth: null,
      availableHeight: null,
    };
    const state = this.state();
    return {
      ...this.overlay().context(),
      state,
      side,
      align,
      arrow,
      availableWidth,
      availableHeight,
    };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.stops.forEach((stop) => stop());
    });
    afterNextRender(() => this.place());
    // Open: the trigger moves focus in, again when opened while animating out. Closed: drawn until
    // what the closed state started has ended, then taken away.
    effect(() => {
      const open = this.open();
      const state = this.state();
      untracked(() => {
        const overlay = this.overlay();
        if (state === 'open') {
          overlay.pane.set(this.node);
          overlay.shown?.(this.node);
        } else if (!open) {
          // Once this pass has committed, which is what starts what `closed` animates.
          queueMicrotask(this.whenStill);
        }
      });
    });
    // The safe area changing (a rotation), and the options changing while open.
    effect(() => {
      this.safeArea.insets();
      this.overlay().placement();
      if (untracked(this.placed)) untracked(() => this.place());
    });
    // The pointer onto the overlay and off it, for a tooltip the pointer can move onto.
    effect((onCleanup) => {
      const overlay = this.overlay();
      if (!overlay.hovered) return;
      const enter = this.engine.setEventListener(this.node, 'topPointerEnter', () =>
        overlay.hovered!(true),
      );
      const leave = this.engine.setEventListener(this.node, 'topPointerLeave', () =>
        overlay.hovered!(false),
      );
      onCleanup(() => (enter(), leave()));
    });
  }

  private readonly stops: (() => void)[] = [];

  /**
   * Listens once its inputs are in, so its own first layout places it too, as well as the render:
   * whichever comes first once native has laid it out.
   */
  ngOnInit(): void {
    const listen = (node: HostNode, type: string, listener: (event: unknown) => void) =>
      this.stops.push(this.engine.setEventListener(node, type, listener));
    const overlay = this.overlay();
    overlay.pane.set(this.node);
    // Its own size changing (new text), the window resizing, and the anchor moving in its parent.
    listen(this.node, 'topLayout', (event) => {
      const size = (event as { nativeEvent?: { layout?: { width: number; height: number } } })
        .nativeEvent?.layout;
      const was = untracked(this.placed);
      if (!size || !was || size.width !== was.width || size.height !== was.height) this.place();
    });
    listen(this.outlet, 'topLayout', () => this.place());
    listen(overlay.anchor, 'topLayout', () => this.place());
    for (let at = overlay.anchor.parent; at; at = at.parent) {
      const scrollView = at;
      listen(scrollView, 'topScroll', () => {
        this.scrolled.add(scrollView);
        if (overlay.scrolled) overlay.scrolled();
        else this.place();
      });
    }
  }

  /** Measure the outlet, the anchor, this view and the scroll views that moved, then place it. */
  private place(): void {
    const overlay = untracked(this.overlay);
    const clips = [...this.scrolled];
    const nodes = [this.outlet, overlay.anchor, this.node, ...clips];
    const frames: WindowFrame[] = [];
    let waiting = nodes.length;
    nodes.forEach((node, at) =>
      this.engine.measure(node, (frame) => {
        frames[at] = frame;
        if (--waiting === 0) this.settle(overlay, frames);
      }),
    );
  }

  private settle(overlay: AnchoredOverlay, [window, anchor, own, ...clips]: WindowFrame[]): void {
    const insets = untracked(this.safeArea.insets);
    const boundary = {
      x: window.x + insets.left,
      y: window.y + insets.top,
      width: window.width - insets.left - insets.right,
      height: window.height - insets.top - insets.bottom,
    };
    const floating = { width: own.width, height: own.height };
    const placed = placeFloating({
      ...untracked(overlay.placement),
      anchor,
      floating,
      boundary,
    });
    const first = untracked(this.placed) === null;
    this.placed.set({ ...placed, ...floating, x: placed.x - window.x, y: placed.y - window.y });
    this.detached.set(clips.some((clip) => !overlaps(anchor, clip)));
    if (first) nextFrame(() => this.entered.set(true));
  }

  /** Released once nothing in it animates; `release` keeps one opened again meanwhile. */
  private readonly whenStill = (): void => {
    if (this.gone) return;
    if (animating(this.node)) return nextFrame(this.whenStill);
    this.overlays.release(untracked(this.overlay));
  };
}

const overlaps = (a: WindowFrame, b: WindowFrame): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Where anchored overlays are drawn: once, last in the app's root, filling the window, so they
 * draw over everything. It draws each open tooltip and popover at its trigger, placed with
 * `placeFloating` inside the window less its safe area, hidden until measured, and placed again
 * while open when its size, the window or the anchor changes. Its template is the tooltips' look;
 * a popover brings its own.
 *
 *     <overlay-outlet>
 *       <ng-template let-text let-side="side" let-arrow="arrow">
 *         <view class="tip" [attr.data-side]="side">
 *           <view class="arrow" [style.left.px]="arrow"></view>
 *           <view class="pill"><text>{{ text }}</text></view>
 *         </view>
 *       </ng-template>
 *     </overlay-outlet>
 */
@Component({
  selector: 'overlay-outlet',
  imports: [OverlayPane, TemplateSlot, View],
  template: `
    @for (overlay of overlays.drawn(); track overlay) {
      <view
        class="pane"
        #pane="overlayPane"
        [overlayPane]="overlay"
        [role]="overlay.role === 'dialog' ? 'dialog' : undefined"
        [aria-hidden]="overlay.role === 'tooltip' || pane.state() === 'closed' ? true : undefined"
      >
        <ng-container
          [templateSlot]="overlay.template() ?? template()!"
          [templateSlotContext]="pane.context()"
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
    .pane {
      position: absolute;
    }
    .pane.interactive {
      pointer-events: auto;
    }
  `,
})
export class OverlayOutlet {
  /** How long a pointer rests on a tooltip's trigger before it opens, in ms. */
  readonly openDelay = input(500);
  /** How soon after a tooltip closes the next opens with no delay, in ms. */
  readonly skipDelay = input(300);
  /** How long a tooltip stays after the pointer leaves, so it can move onto the tooltip, in ms. */
  readonly closeDelay = input(100);

  readonly node = inject(ElementRef).nativeElement as HostNode;
  protected readonly overlays = inject(Overlays);
  protected readonly template = contentChild(TemplateRef);

  constructor() {
    effect(() => {
      this.overlays.openDelay = this.openDelay();
      this.overlays.skipDelay = this.skipDelay();
      this.overlays.closeDelay = this.closeDelay();
    });
  }
}
