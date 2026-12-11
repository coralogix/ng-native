import {
  ApplicationRef,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  EnvironmentInjector,
  Injectable,
  Injector,
  RendererFactory2,
  TemplateRef,
  type ComponentRef,
  type OnInit,
  afterEveryRender,
  afterNextRender,
  computed,
  createComponent,
  effect,
  inject,
  input,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import { Menus, SafeArea } from '@ng-native/device';
import {
  HostEngine,
  type HostNode,
  type ScrollAxis,
  type ScrollRange,
  type WindowFrame,
} from '@ng-native/fabric';
import {
  placeFloating,
  type FloatingAlign,
  type FloatingSide,
  type PlaceFloatingOptions,
} from './place-floating.ts';
import { TemplateSlot } from './template-slot.ts';
import { Text } from './text.ts';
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
 * One overlay drawn at an anchor, over the window the anchor is in. A behaviour such as
 * `tooltipTrigger` or `popoverTrigger` makes one and opens it with `Overlays.open`.
 */
export interface AnchoredOverlay {
  readonly anchor: HostNode;
  /** The trigger's injector, whose window the overlay is drawn in. */
  readonly injector: Injector;
  /** Its template, or null for the tooltips' look (see `overlayTooltip`). */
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
  /** A scroll view the anchor is in scrolled. The overlay follows the anchor either way. */
  scrolled?(): void;
  /** The pointer came onto the overlay, or left it. */
  hovered?(inside: boolean): void;
  /**
   * The anchor stopped being seen while open: it or a view around it is `display: none`, or the
   * screen it is on is going, under a screen pushed over it or for another tab.
   */
  anchorHidden?(): void;
}

/**
 * The overlays open now and those still drawn, in this order, the last on top, and the tooltips'
 * timing. Each page's overlays (a window's root, or a modal or screen presented over it) are drawn
 * by a layer of their own, put last in the page as the first opens there and kept for the page's
 * life, so they draw over everything on it.
 */
@Injectable({ providedIn: 'root' })
export class Overlays {
  readonly opened = signal<readonly AnchoredOverlay[]>([]);
  /** The open overlays and those closed but still animating out. */
  readonly drawn = signal<readonly AnchoredOverlay[]>([]);
  /** How long a pointer rests on a tooltip's trigger before it opens, in ms. */
  openDelay = 500;
  /** How soon after a tooltip closes the next opens with no delay, in ms. */
  skipDelay = 300;
  /** How long a tooltip stays after the pointer leaves, so it can move onto the tooltip, in ms. */
  closeDelay = 100;
  /** Each window's tooltip template, by its engine, from `overlayTooltip`. */
  readonly tooltips = signal<ReadonlyMap<HostEngine, TemplateRef<unknown>>>(new Map());
  private readonly menus = inject(Menus);
  private readonly environment = inject(EnvironmentInjector);
  private readonly app = inject(ApplicationRef);
  /** Each page's layer, by the page: a window's root, or a modal or screen presented over it. */
  private readonly layers = new Map<
    HostNode,
    { layer: ComponentRef<OverlayLayer>; engine: HostEngine }
  >();
  private stopEscape: (() => void) | null = null;

  /** Each overlay's window, read as it opens: its trigger may be gone by the time it is released. */
  private readonly engines = new WeakMap<AnchoredOverlay, HostEngine>();
  /** The page each overlay is drawn on, read as it opens. */
  private readonly pages = new WeakMap<AnchoredOverlay, HostNode>();

  constructor() {
    // The app going (a reload, or a test's render) takes its layers with it.
    inject(DestroyRef).onDestroy(() => {
      this.stopEscape?.();
      for (const { layer } of this.layers.values()) layer.destroy();
      this.layers.clear();
    });
  }

  /** The window an overlay is drawn in. */
  engineOf(overlay: AnchoredOverlay): HostEngine {
    let engine = this.engines.get(overlay);
    if (!engine) this.engines.set(overlay, (engine = overlay.injector.get(HostEngine)));
    return engine;
  }

  /** The page an overlay is drawn on: the one its anchor was on as it opened. */
  pageOf(overlay: AnchoredOverlay): HostNode | undefined {
    return this.pages.get(overlay);
  }

  open(overlay: AnchoredOverlay): void {
    this.mount(overlay);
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
    this.sweep();
  }

  /**
   * The layer of the page the anchor is on, made and put last in that page as its first overlay
   * opens: the window's root, or a modal or a screen presented over it, which the root's layer
   * would be under. It stays for the page's life, as CDK's overlay container does: a child taken
   * out of a window's root leaves presses in that window unanswered on macOS.
   */
  private mount(overlay: AnchoredOverlay): void {
    this.sweep();
    const engine = this.engineOf(overlay);
    const page = engine.pageOf(overlay.anchor);
    if (!page)
      throw new Error('[angular-native] Overlays: this host has no window root to draw in.');
    this.pages.set(overlay, page);
    if (this.layers.has(page)) return;
    const from = overlay.injector;
    const layer = createComponent(OverlayLayer, {
      environmentInjector: this.environment,
      // The window's renderer, engine and safe area, not the app's: what a window's own root has.
      elementInjector: Injector.create({
        providers: [
          { provide: RendererFactory2, useValue: from.get(RendererFactory2) },
          { provide: HostEngine, useValue: engine },
          { provide: SafeArea, useValue: from.get(SafeArea) },
        ],
      }),
    });
    layer.instance.page = page;
    from
      .get(RendererFactory2)
      .createRenderer(null, null)
      .appendChild(page, layer.location.nativeElement);
    this.layers.set(page, { layer, engine });
    this.app.attachView(layer.hostView);
    layer.changeDetectorRef.markForCheck();
  }

  /** Let go of the layers of pages that are gone: a modal closed, or the window. */
  private sweep(): void {
    for (const [page, { layer, engine }] of this.layers) {
      if (within(page, engine.rootNode())) continue;
      this.layers.delete(page);
      layer.destroy();
    }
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
    '[style.transform]': 'shadowShift()',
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
  private readonly layer = inject(OverlayLayer).node;
  /** Where it was put, in the layer's coordinates, and the size it was placed at. */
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
  /**
   * The scroll view native moves this with on every frame it scrolls, before JavaScript hears of
   * it, and where that scroll view was as the drive was made. `placed` is where it is drawn with
   * the scroll view there: native moves it back by however far the scroll view has gone since.
   */
  private follow: { scroll: HostNode; axis: ScrollAxis; from: number } | null = null;
  /**
   * How far native has moved it, committed once the scroll pauses so the shadow tree, which
   * measuring reads, says where it is drawn. Native keeps drawing its own transform over it.
   */
  protected readonly shadowShift = signal<string | null>(null);
  private shadowTimer: ReturnType<typeof setTimeout> | undefined;
  /** The frames last measured, and where the followed scroll view was then. */
  private measured: { frames: WindowFrame[]; offset: number } | null = null;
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
      clearTimeout(this.shadowTimer);
    });
    afterNextRender(() => this.place());
    // A class or style that hides the anchor is in place once the render that set it has run.
    afterEveryRender(() => {
      const overlay = untracked(this.overlay);
      if (untracked(this.open) && !this.engine.displayed(overlay.anchor)) overlay.anchorHidden?.();
    });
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
    listen(this.layer, 'topLayout', () => this.place());
    listen(overlay.anchor, 'topLayout', () => this.place());
    // The nearest scroll view moves it on the native side, in the frame it moves the anchor.
    const around = this.engine.drivesScroll ? this.engine.scrollOf(overlay.anchor) : null;
    const drive =
      around &&
      this.engine.driveByScroll(
        this.node,
        around.scroll,
        around.axis,
        following(around.offset),
        [],
        around.offset,
      );
    if (around && drive) {
      this.follow = { scroll: around.scroll, axis: around.axis, from: around.offset };
      this.scrolled.add(around.scroll);
      this.stops.push(() => drive.stop());
    }
    for (let at = overlay.anchor.parent; at; at = at.parent) {
      const scrollView = at;
      listen(scrollView, 'topScroll', (event) => {
        this.scrolled.add(scrollView);
        overlay.scrolled?.();
        const follow = this.follow;
        if (scrollView !== follow?.scroll) return this.place();
        const offset = (event as { nativeEvent?: { contentOffset?: Record<ScrollAxis, number> } })
          .nativeEvent?.contentOffset?.[follow.axis];
        this.scrolledTo(offset ?? 0);
      });
      // The screen it is on going: another pushed over it, or another tab chosen. It stays mounted.
      if (overlay.anchorHidden) listen(at, 'topWillDisappear', () => overlay.anchorHidden!());
    }
  }

  /** Measure the layer, the anchor, this view and the scroll views that moved, then place it. */
  private place(): void {
    const overlay = untracked(this.overlay);
    const clips = [...this.scrolled];
    const nodes = [this.layer, overlay.anchor, this.node, ...clips];
    const frames: WindowFrame[] = [];
    let waiting = nodes.length;
    nodes.forEach((node, at) =>
      this.engine.measure(node, (frame) => {
        frames[at] = frame;
        if (--waiting > 0) return;
        const offset = this.follow ? (this.engine.scrollOf(overlay.anchor)?.offset ?? 0) : 0;
        this.measured = { frames, offset };
        this.settle(overlay, frames, offset);
      }),
    );
  }

  /**
   * The followed scroll view scrolled to `offset`: the anchor has moved by as much since it was
   * measured, which needs no measuring. Native has moved this already; what changes here is only
   * what native cannot do, a flip or a shift.
   */
  private scrolledTo(offset: number): void {
    const { measured, follow } = this;
    if (!measured || !follow) return this.place();
    const [window, anchor, ...rest] = measured.frames;
    const moved = { ...anchor!, [follow.axis]: anchor![follow.axis] - (offset - measured.offset) };
    this.settle(untracked(this.overlay), [window!, moved, ...rest], offset);
  }

  /** Place it at the frames measured, with the followed scroll view at `offset`. */
  private settle(
    overlay: AnchoredOverlay,
    [window, anchor, own, ...clips]: WindowFrame[],
    offset: number,
  ): void {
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
    // Native moves it back by how far the scroll view has gone since the drive was made.
    const ahead = this.follow ? offset - this.follow.from : 0;
    const along = this.follow?.axis;
    if (along) this.shiftShadow(along, ahead);
    this.placed.set({
      ...placed,
      ...floating,
      x: placed.x - window.x + (along === 'x' ? ahead : 0),
      y: placed.y - window.y + (along === 'y' ? ahead : 0),
    });
    this.detached.set(clips.some((clip) => !overlaps(anchor, clip)));
    if (first) nextFrame(() => this.entered.set(true));
  }

  /** Commit native's move of `ahead` back along `axis` once no scroll has come for a while. */
  private shiftShadow(axis: ScrollAxis, ahead: number): void {
    clearTimeout(this.shadowTimer);
    const shift = ahead ? `translate${axis.toUpperCase()}(${-ahead}px)` : null;
    if (shift === untracked(this.shadowShift)) return;
    this.shadowTimer = setTimeout(() => this.shadowShift.set(shift), SCROLL_SETTLE_MS);
  }

  /** Released once nothing in it animates; `release` keeps one opened again meanwhile. */
  private readonly whenStill = (): void => {
    if (this.gone) return;
    if (animating(this.node)) return nextFrame(this.whenStill);
    this.overlays.release(untracked(this.overlay));
  };
}

/** As long as the engine waits to commit a sticky header's move: React Native's own wait. */
const SCROLL_SETTLE_MS = 64;

/** A translate of `from` less the scroll view's offset: back by however far it has scrolled. */
const following = (from: number): ScrollRange => ({
  input: [from - 1e7, from + 1e7],
  output: [1e7, -1e7],
});

const overlaps = (a: WindowFrame, b: WindowFrame): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The tooltips' look in this window: an `<ng-template>` given the text as `let-text`, and where it
 * settled. Without one, a tooltip is a dark pill with its text.
 *
 *     <ng-template overlayTooltip let-text let-side="side" let-arrow="arrow">
 *       <view class="tip" [attr.data-side]="side">
 *         <view class="arrow" [style.left.px]="arrow"></view>
 *         <view class="pill"><text>{{ text }}</text></view>
 *       </view>
 *     </ng-template>
 */
@Directive({ selector: 'ng-template[overlayTooltip]' })
export class OverlayTooltip {
  constructor() {
    const overlays = inject(Overlays);
    const engine = inject(HostEngine);
    const template = inject(TemplateRef);
    const set = (to: TemplateRef<unknown> | null) =>
      overlays.tooltips.update((all) => {
        const next = new Map(all);
        if (to) next.set(engine, to);
        else if (next.get(engine) === template) next.delete(engine);
        return next;
      });
    set(template);
    inject(DestroyRef).onDestroy(() => set(null));
  }
}

/**
 * Where one page's overlays are drawn: filling the page (the window's root, or a modal or screen
 * presented over it), last in it, taking the pointer
 * only where an overlay that takes it is drawn. `Overlays` makes it; an app never does.
 */
@Component({
  selector: 'ngn-overlay-layer',
  // What a Node test gives the window's frame under, in `fabric.frames`.
  host: { nativeID: 'overlays' },
  imports: [OverlayPane, TemplateSlot, Text, View],
  template: `
    @for (overlay of drawn(); track overlay) {
      <view
        class="pane"
        #pane="overlayPane"
        [overlayPane]="overlay"
        [role]="overlay.role === 'dialog' ? 'dialog' : undefined"
        [aria-hidden]="overlay.role === 'tooltip' || pane.state() === 'closed' ? true : undefined"
      >
        <ng-container
          [templateSlot]="overlay.template() ?? tooltip() ?? pill"
          [templateSlotContext]="pane.context()"
        />
      </view>
    }
    <ng-template #pill let-text>
      <view class="pill"
        ><text class="pill-text">{{ text }}</text></view
      >
    </ng-template>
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
    .pill {
      padding: 4px 8px;
      border-radius: 6px;
      background-color: #1c1c1e;
    }
    .pill-text {
      color: white;
      font-size: 12px;
    }
  `,
})
export class OverlayLayer {
  readonly node = inject(ElementRef).nativeElement as HostNode;
  /** The page it is drawn on, set as it is made. */
  page: HostNode | null = null;
  private readonly overlays = inject(Overlays);
  private readonly engine = inject(HostEngine);
  protected readonly drawn = computed(() =>
    this.overlays.drawn().filter((one) => this.overlays.pageOf(one) === this.page),
  );
  protected readonly tooltip = computed(() => this.overlays.tooltips().get(this.engine) ?? null);
}
