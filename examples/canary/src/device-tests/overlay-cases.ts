/**
 * The app-drawn tooltip and popover on a device: a screen with one trigger moved to each spot the
 * cases need, the overlay opened from code, and its frames checked against where `placeFloating`
 * says it goes. Shared by the macOS and the phone device tests.
 */
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import {
  OverlayTooltip,
  PopoverTrigger,
  Pressable,
  SafeAreaProvider,
  ScrollView,
  Text,
  TooltipTrigger,
  View,
  type FloatingAlign,
  type FloatingPlacement,
  type FloatingSide,
} from '@ng-native/components';
import { SafeArea } from '@ng-native/device';
import { TooltipBubble } from '../app/overlays/tooltip-bubble.ts';
import { measure, screen, settle, type Frame } from '@ng-native/testing/device';

export interface Options {
  side: FloatingSide;
  align?: FloatingAlign;
  sideOffset?: number;
  alignOffset?: number;
  avoidCollisions?: boolean;
  collisionPadding?: number | Partial<Record<FloatingSide, number>>;
  arrowPadding?: number;
  fallbackPlacements?: FloatingPlacement[];
  fallbackAxisSideDirection?: 'none' | 'start' | 'end';
}

/** Where the trigger goes, inside the safe area. */
export type Spot =
  'center' | 'near-top' | 'top' | 'bottom' | 'left' | 'right' | 'bottom-right' | 'left-small';

export interface OverlayCase {
  name: string;
  at: Spot;
  text?: string;
  options: (boundary: Frame) => Options;
  expect: {
    side: FloatingSide;
    /** Pushed in from an edge, along the trigger's edge, rather than aligned. */
    shifted?: 'start' | 'end';
    /** The arrow held `arrowPadding` from the overlay's start or end, short of the trigger's centre. */
    arrowClamped?: 'start' | 'end';
    /** Allowed past the safe area, with `avoidCollisions` off, and still partly inside it. */
    overflows?: boolean;
    /** Wrapped onto more than one line, inside the room it was given. */
    wraps?: boolean;
  };
}

const twelve: OverlayCase[] = (['top', 'right', 'bottom', 'left'] as const).flatMap((side) =>
  (['start', 'center', 'end'] as const).map((align) => ({
    name: `${side}-${align}`,
    at: 'center' as const,
    // Taller than the trigger on the left and right, so start, centre and end differ.
    text: side === 'left' || side === 'right' ? 'A tooltip\non two lines' : undefined,
    options: () => ({ side, align }),
    expect: { side },
  })),
);

export const CASES: OverlayCase[] = [
  ...twelve,
  {
    name: 'offsets-bottom-start',
    at: 'center',
    options: () => ({ side: 'bottom', align: 'start', sideOffset: 16, alignOffset: 10 }),
    expect: { side: 'bottom' },
  },
  {
    name: 'offsets-top-end',
    at: 'center',
    options: () => ({ side: 'top', align: 'end', sideOffset: 16, alignOffset: 10 }),
    expect: { side: 'top' },
  },
  {
    name: 'flip-top-edge',
    at: 'top',
    options: () => ({ side: 'top' }),
    expect: { side: 'bottom' },
  },
  {
    name: 'flip-bottom-edge',
    at: 'bottom',
    options: () => ({ side: 'bottom' }),
    expect: { side: 'top' },
  },
  {
    name: 'flip-left-edge',
    at: 'left',
    options: () => ({ side: 'left' }),
    expect: { side: 'right' },
  },
  {
    name: 'flip-right-edge',
    at: 'right',
    options: () => ({ side: 'right' }),
    expect: { side: 'left' },
  },
  {
    name: 'perpendicular-fallback',
    at: 'center',
    // Room above and below the trigger taken away, so only its sides are left.
    options: (b) => ({
      side: 'top',
      fallbackAxisSideDirection: 'end',
      collisionPadding: { top: b.height / 2 - 24, bottom: b.height / 2 - 24, left: 8, right: 8 },
    }),
    expect: { side: 'right' },
  },
  {
    name: 'fallback-placements',
    at: 'top',
    options: () => ({ side: 'top', fallbackPlacements: ['left', 'right'] }),
    expect: { side: 'left', shifted: 'start', arrowClamped: 'start' },
  },
  {
    name: 'shift-left-edge',
    at: 'left',
    text: 'Kept inside on the left',
    // The trigger's centre is 24pt in, 1pt short of the nearest the arrow comes (12 + 6 + 7).
    options: () => ({ side: 'bottom', collisionPadding: 12 }),
    expect: { side: 'bottom', shifted: 'start', arrowClamped: 'start' },
  },
  {
    name: 'shift-right-edge',
    at: 'right',
    text: 'Kept inside on the right',
    options: () => ({ side: 'bottom', collisionPadding: 12 }),
    expect: { side: 'bottom', shifted: 'end' },
  },
  {
    name: 'shift-top-edge',
    at: 'top',
    text: 'Kept below the top',
    options: () => ({ side: 'right', collisionPadding: 12 }),
    expect: { side: 'right', shifted: 'start', arrowClamped: 'start' },
  },
  {
    name: 'shift-bottom-edge',
    at: 'bottom',
    text: 'Kept above the bottom',
    options: () => ({ side: 'left', collisionPadding: 12 }),
    expect: { side: 'left', shifted: 'end', arrowClamped: 'end' },
  },
  {
    name: 'arrow-padding-clamp',
    at: 'left-small',
    text: 'The arrow stops short',
    options: () => ({ side: 'bottom', collisionPadding: 12, arrowPadding: 10 }),
    expect: { side: 'bottom', shifted: 'start', arrowClamped: 'start' },
  },
  {
    name: 'no-collision-avoidance',
    // Too near the top for the room above: kept on top all the same, past the edge.
    at: 'near-top',
    text: 'Left where it was put, past the edge',
    options: () => ({ side: 'top', avoidCollisions: false }),
    expect: { side: 'top', overflows: true },
  },
  {
    name: 'long-text-wraps',
    at: 'center',
    text:
      'A long tooltip wraps against the room it is given, as availableWidth, rather ' +
      'than running past the edge of the window',
    // A boundary 280pt wide, whatever the window, so the text has to wrap.
    options: (b) => {
      const inset = Math.max(8, (b.width - 280) / 2);
      return { side: 'top', collisionPadding: { top: 8, bottom: 8, left: inset, right: inset } };
    },
    expect: { side: 'top', wraps: true },
  },
];

const STYLES = `
  :host,
  safe-area-provider {
    flex: 1;
  }
  .stage {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    background-color: #f4f4f6;
  }
  .anchor {
    position: absolute;
    border-radius: 8px;
    background-color: #3366cc;
    align-items: center;
    justify-content: center;
  }
  .anchor-label {
    color: white;
    font-size: 13px;
  }
  .card {
    width: 200px;
    padding: 12px;
    gap: 8px;
    border-radius: 12px;
    background-color: white;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  }
  @media (prefers-color-scheme: dark) {
    .stage {
      background-color: #111114;
    }
    .card {
      background-color: #2c2c2e;
    }
    .card-text {
      color: #f2f2f7;
    }
  }
`;

/** One trigger, put where a case wants it, and the tooltips' template. */
@Component({
  selector: 'test-overlay-cases',
  imports: [
    OverlayTooltip,
    PopoverTrigger,
    Pressable,
    SafeAreaProvider,
    Text,
    TooltipBubble,
    TooltipTrigger,
    View,
  ],
  styles: [STYLES],
  template: `
    <safe-area-provider>
      <view testID="stage" class="stage">
        <pressable
          #tip="tooltipTrigger"
          testID="anchor"
          class="anchor"
          [style.left.px]="frame().x"
          [style.top.px]="frame().y"
          [style.width.px]="frame().width"
          [style.height.px]="frame().height"
          [style.display]="hidden() ? 'none' : 'flex'"
          [tooltipTrigger]="text()"
          [tooltipSide]="options().side"
          [tooltipAlign]="options().align ?? 'center'"
          [tooltipSideOffset]="options().sideOffset ?? 8"
          [tooltipAlignOffset]="options().alignOffset ?? 0"
          [tooltipAvoidCollisions]="options().avoidCollisions ?? true"
          [tooltipCollisionPadding]="options().collisionPadding ?? 8"
          [tooltipArrowPadding]="options().arrowPadding ?? 6"
          [tooltipArrowSize]="14"
          [tooltipFallbackPlacements]="options().fallbackPlacements"
          [tooltipFallbackAxisSideDirection]="options().fallbackAxisSideDirection ?? 'none'"
          [popoverTrigger]="card"
          [popoverSide]="options().side"
          [popoverSideOffset]="8"
          [popoverCollisionPadding]="8"
        >
          <text class="anchor-label">{{ label() }}</text>
        </pressable>
      </view>
      <ng-template
        overlayTooltip
        let-text
        let-side="side"
        let-arrow="arrow"
        let-availableWidth="availableWidth"
      >
        <x-tooltip-bubble
          [text]="text"
          [side]="side"
          [arrow]="arrow"
          [availableWidth]="availableWidth"
        />
      </ng-template>
      <ng-template #card let-close>
        <view testID="card" class="card">
          <text class="card-text">A popover the app draws</text>
          <pressable testID="close" (press)="close()"
            ><text class="card-text">Close</text></pressable
          >
        </view>
      </ng-template>
    </safe-area-provider>
  `,
})
export class OverlayCases {
  readonly frame = signal<Frame>({ x: 0, y: 0, width: 44, height: 32 });
  readonly options = signal<Options>({ side: 'top' });
  readonly text = signal('A tooltip');
  readonly label = signal('A');
  /** Whether the trigger is `display: none`. */
  readonly hidden = signal(false);
  readonly tip = viewChild.required<TooltipTrigger>('tip');
  readonly popover = viewChild.required(PopoverTrigger);
  private readonly safeArea = inject(SafeArea);
  readonly insets = computed(() => this.safeArea.insets());
  /** Whether the provider has reported, so `insets` are the window's. */
  readonly reported = computed(() => this.safeArea.frame() !== null);
}

/** Frames until what was asked has been committed, laid out, measured and placed. */
export async function frames(count = 6): Promise<void> {
  for (let i = 0; i < count; i++) await settle();
}

/** The stage, which fills the window as the overlays' layer does. */
export const stageFrame = (): Frame => measure(screen.getByTestId('stage'))!;

/** The window less its safe area: where overlays are kept. */
export function boundaryOf(cases: OverlayCases): Frame {
  const window = stageFrame();
  const insets = cases.insets();
  return {
    x: window.x + insets.left,
    y: window.y + insets.top,
    width: window.width - insets.left - insets.right,
    height: window.height - insets.top - insets.bottom,
  };
}

/** Where a spot puts the trigger, in the stage's coordinates, 2pt inside the safe area. */
export function spot(at: Spot, boundary: Frame, window: Frame): Frame {
  const size = at === 'left-small' ? { width: 12, height: 24 } : { width: 44, height: 32 };
  const left = boundary.x - window.x + 2;
  const top = boundary.y - window.y + 2;
  const right = left + boundary.width - size.width - 4;
  const bottom = top + boundary.height - size.height - 4;
  const midX = left - 2 + (boundary.width - size.width) / 2;
  const midY = top - 2 + (boundary.height - size.height) / 2;
  const spots: Record<Spot, [number, number]> = {
    center: [midX, midY],
    'near-top': [midX, top + 26],
    top: [midX, top],
    bottom: [midX, bottom],
    left: [left, midY],
    right: [right, midY],
    'bottom-right': [right, bottom],
    'left-small': [left, midY],
  };
  const [x, y] = spots[at];
  return { x: Math.round(x), y: Math.round(y), ...size };
}

export interface Measured {
  name: string;
  side: FloatingSide;
  anchor: Frame;
  overlay: Frame;
  arrow: Frame;
  boundary: Frame;
  /** Each check's measured value, in points, and whether it passed. */
  checks: Record<string, { value: number; pass: boolean }>;
}

const sideOf = (anchor: Frame, overlay: Frame): FloatingSide => {
  if (overlay.y + overlay.height <= anchor.y + 0.5) return 'top';
  if (overlay.y >= anchor.y + anchor.height - 0.5) return 'bottom';
  if (overlay.x + overlay.width <= anchor.x + 0.5) return 'left';
  return 'right';
};

type Checks = Measured['checks'];
type Edges = Record<FloatingSide, number>;

const paddingOf = (pad: Options['collisionPadding'] = 8): Edges =>
  typeof pad === 'number'
    ? { top: pad, right: pad, bottom: pad, left: pad }
    : { top: 0, right: 0, bottom: 0, left: 0, ...pad };

const within = (checks: Checks, name: string, value: number, limit = 1) =>
  (checks[name] = { value: round(value), pass: Math.abs(value) <= limit });

/** Along the trigger's edge: aligned to it, or pushed in from the boundary's padded edge. */
function alongEdge(checks: Checks, one: OverlayCase, options: Options, f: Placed): void {
  const { anchor, overlay, boundary, padding, axis, length, across } = f;
  const alignOffset = options.alignOffset ?? 0;
  const end = (frame: Frame) => frame[axis] + frame[length];
  const centre = (frame: Frame) => frame[axis] + frame[length] / 2;
  const shifted = one.expect.shifted;
  if (shifted === 'start') {
    const edge = boundary[axis] + padding[across ? 'left' : 'top'];
    within(checks, 'start - padded edge', overlay[axis] - edge);
  } else if (shifted === 'end') {
    const edge = end(boundary) - padding[across ? 'right' : 'bottom'];
    within(checks, 'end - padded edge', end(overlay) - edge);
  } else if (options.align === 'start') {
    within(
      checks,
      'start - (anchor start + alignOffset)',
      overlay[axis] - anchor[axis] - alignOffset,
    );
  } else if (options.align === 'end') {
    within(checks, 'end - (anchor end - alignOffset)', end(overlay) - end(anchor) + alignOffset);
  } else {
    within(checks, 'centre - anchor centre', centre(overlay) - centre(anchor));
  }
}

interface Placed {
  anchor: Frame;
  overlay: Frame;
  boundary: Frame;
  padding: Edges;
  axis: 'x' | 'y';
  length: 'width' | 'height';
  across: boolean;
}

/** Measure a placed tooltip and check it against the case, within 1pt. */
export function check(one: OverlayCase, options: Options, boundary: Frame): Measured {
  const anchor = measure(screen.getByTestId('anchor'))!;
  const overlay = measure(screen.getByTestId('tip', { includeHiddenElements: true }))!;
  const arrow = measure(screen.getByTestId('arrow', { includeHiddenElements: true }))!;
  const point = measure(screen.getByTestId('point', { includeHiddenElements: true }))!;
  const side = sideOf(anchor, overlay);
  const across = side === 'top' || side === 'bottom';
  const axis = across ? 'x' : 'y';
  const length = across ? 'width' : 'height';
  const padding = paddingOf(options.collisionPadding);
  const centre = (f: Frame) => f[axis] + f[length] / 2;
  const gap: Edges = {
    top: anchor.y - (overlay.y + overlay.height),
    bottom: overlay.y - (anchor.y + anchor.height),
    left: anchor.x - (overlay.x + overlay.width),
    right: overlay.x - (anchor.x + anchor.width),
  };
  const checks: Checks = {};
  checks['side'] = { value: side === one.expect.side ? 1 : 0, pass: side === one.expect.side };
  within(checks, 'gap - sideOffset', gap[side] - (options.sideOffset ?? 8));
  alongEdge(checks, one, options, { anchor, overlay, boundary, padding, axis, length, across });
  const inset = (options.arrowPadding ?? 6) + 7;
  if (one.expect.arrowClamped === 'start') {
    within(
      checks,
      'arrow centre - (start + arrowPadding + 7)',
      centre(arrow) - overlay[axis] - inset,
    );
  } else if (one.expect.arrowClamped === 'end') {
    const end = overlay[axis] + overlay[length] - inset;
    within(checks, 'arrow centre - (end - arrowPadding - 7)', centre(arrow) - end);
  } else {
    within(checks, 'arrow centre - anchor centre', centre(arrow) - centre(anchor));
  }
  // The turned square's centre on the arrow box's edge next to the pill, so its corner is the tip
  // of the arrow and the rest of it joins the pill.
  const joined: Edges = {
    top: point.y + point.height / 2 - arrow.y,
    bottom: point.y + point.height / 2 - (arrow.y + arrow.height),
    left: point.x + point.width / 2 - arrow.x,
    right: point.x + point.width / 2 - (arrow.x + arrow.width),
  };
  within(checks, 'diamond centre - edge next to the pill', joined[side]);
  within(checks, 'diamond centre - arrow box centre', centre(point) - centre(arrow));
  const outside = Math.max(
    boundary.x + padding.left - overlay.x,
    boundary.y + padding.top - overlay.y,
    overlay.x + overlay.width - (boundary.x + boundary.width - padding.right),
    overlay.y + overlay.height - (boundary.y + boundary.height - padding.bottom),
  );
  const overflows = one.expect.overflows === true;
  checks['past padded boundary'] = {
    value: round(outside),
    pass: overflows ? outside > 0 && outside < overlay[length] : outside <= 1,
  };
  if (one.expect.wraps) {
    const room = boundary.width - padding.left - padding.right;
    checks['height (one line is 32)'] = { value: round(overlay.height), pass: overlay.height > 48 };
    within(checks, 'width past the room', Math.max(0, overlay.width - room));
  }
  return { name: one.name, side, anchor, overlay, arrow, boundary, checks };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Put the trigger where the case wants it and open its tooltip. */
export async function open(cases: OverlayCases, one: OverlayCase): Promise<Options> {
  await until(() => cases.reported());
  const boundary = boundaryOf(cases);
  const options = one.options(boundary);
  cases.frame.set(spot(one.at, boundary, stageFrame()));
  cases.options.set(options);
  cases.text.set(one.text ?? 'A tooltip');
  await frames(3);
  cases.tip().show();
  await placed();
  return options;
}

/** Frames until `done`, for at most 2 seconds: native reports layout a frame or more later. */
export async function until(done: () => boolean): Promise<void> {
  const stop = Date.now() + 2000;
  while (!done() && Date.now() < stop) {
    await new Promise((resolve) => setTimeout(resolve, 16));
    await settle();
  }
}

/** Until the overlay has kept the same frame for three frames. */
export async function placed(): Promise<void> {
  let last = '';
  let same = 0;
  await until(() => {
    const tip = screen.queryByTestId('tip', { includeHiddenElements: true });
    const frame = tip ? JSON.stringify(measure(tip)) : '';
    same = frame && frame === last ? same + 1 : 0;
    last = frame;
    return same >= 3;
  });
}

/** A popover on a trigger in a scroll view, to scroll while it is open. */
@Component({
  selector: 'test-overlay-scroll',
  imports: [PopoverTrigger, Pressable, SafeAreaProvider, ScrollView, Text, View],
  styles: [STYLES],
  template: `
    <safe-area-provider>
      <view testID="stage" class="stage">
        <scroll-view #scroller testID="scroller" style="flex: 1">
          <view style="height: 240px"></view>
          <pressable
            testID="anchor"
            class="anchor"
            style="position: relative; align-self: center; width: 120px; height: 32px"
            [popoverTrigger]="card"
            [popoverSideOffset]="8"
            [popoverHideWhenDetached]="true"
          >
            <text class="anchor-label">Scroll with it</text>
          </pressable>
          <view style="height: 2000px"></view>
        </scroll-view>
      </view>
      <ng-template #card let-close>
        <view testID="card" class="card"><text class="card-text">Follows its trigger</text></view>
      </ng-template>
    </safe-area-provider>
  `,
})
export class OverlayScroll {
  readonly scroller = viewChild.required<ScrollView>('scroller');
  readonly popover = viewChild.required(PopoverTrigger);
}

/** The popover's gap below its trigger and its centre less the trigger's, in points. */
export function popoverOffsets(): { gap: number; centre: number; card: Frame; anchor: Frame } {
  const anchor = measure(screen.getByTestId('anchor'))!;
  const card = measure(screen.getByTestId('card'))!;
  return {
    gap: round(card.y - (anchor.y + anchor.height)),
    centre: round(card.x + card.width / 2 - (anchor.x + anchor.width / 2)),
    card,
    anchor,
  };
}

/** Until the card has kept the same frame for three frames. */
export async function cardPlaced(): Promise<void> {
  let last = '';
  let same = 0;
  await until(() => {
    const card = screen.queryByTestId('card');
    const frame = card ? JSON.stringify(measure(card)) : '';
    same = frame && frame === last ? same + 1 : 0;
    last = frame;
    return same >= 3;
  });
}
