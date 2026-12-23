/**
 * Where a floating element goes beside an anchor: Floating UI's `computePosition` with the
 * middleware Radix's Popper uses, in this order: `offset`, `shift` (along the anchor's edge, with
 * `limitShift`), `flip`, `size` and `arrow`. Pure, so the app-drawn tooltip and popover and an app's
 * own overlay share it, and it is tested as a table.
 */

export type FloatingSide = 'top' | 'right' | 'bottom' | 'left';
export type FloatingAlign = 'start' | 'center' | 'end';
/** A side, or a side and an alignment, as Floating UI writes a placement: `top`, `right-start`. */
export type FloatingPlacement = FloatingSide | `${FloatingSide}-${'start' | 'end'}`;

export interface FloatingRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PlaceFloatingOptions {
  /** The element it points at, in the same coordinates as `boundary`. */
  anchor: FloatingRect;
  /** The floating element's size. */
  floating: { readonly width: number; readonly height: number };
  /** What it is kept inside: the window, or its safe area. */
  boundary: FloatingRect;
  /** The side of the anchor to place it on. Default `bottom`. */
  side?: FloatingSide;
  /** Where along that side. Default `center`. */
  align?: FloatingAlign;
  /** The gap between the anchor and the floating element. Default 0. */
  sideOffset?: number;
  /** A shift along the side from the `start` or `end` alignment, inward. Ignored when centred. */
  alignOffset?: number;
  /** Flip and shift to stay inside the boundary. Default true; false leaves it where it was put. */
  avoidCollisions?: boolean;
  /** The placements tried, in order, when the asked one overflows. Default: see `flipAlignment`. */
  fallbackPlacements?: readonly FloatingPlacement[];
  /** After the default fallbacks, try the perpendicular sides: `start` (left or top) first, or `end`. */
  fallbackAxisSideDirection?: 'none' | 'start' | 'end';
  /** When nothing fits: the placement that overflows least (`bestFit`), or the asked one. */
  fallbackStrategy?: 'bestFit' | 'initialPlacement';
  /** Whether the default fallbacks include the opposite alignment. Default true. */
  flipAlignment?: boolean;
  /** Room kept free inside the boundary, on every side or per side. Default 0. */
  collisionPadding?: number | Partial<Record<FloatingSide, number>>;
  /** How close the arrow may come to the floating element's ends. Default 0. */
  arrowPadding?: number;
  /** The arrow's length along the floating element's edge, so it stays whole. Default 0. */
  arrowSize?: number;
}

export interface FloatingPlaced {
  /** The floating element's top-left corner, in the boundary's coordinates. */
  x: number;
  y: number;
  /** Where it settled, after any flip. */
  side: FloatingSide;
  align: FloatingAlign;
  /**
   * The anchor's centre less the floating element's centre along its edge: 0 when centred, and
   * the shift when kept inside, clamped so an arrow stays `arrowPadding` from the ends.
   */
  arrow: number;
  /** The room there is for it, as Floating UI's `size` gives, for its template to cap itself. */
  availableWidth: number;
  availableHeight: number;
}

type Overflow = Record<FloatingSide, number>;
interface Place {
  side: FloatingSide;
  align: FloatingAlign;
}
interface Point {
  x: number;
  y: number;
}
/** The options with their defaults, and the padding on every side. */
type State = Required<
  Omit<PlaceFloatingOptions, 'fallbackPlacements' | 'collisionPadding' | 'side' | 'align'>
> &
  Pick<PlaceFloatingOptions, 'fallbackPlacements'> & { padding: Overflow };

const OPPOSITE: Record<FloatingSide, FloatingSide> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};
const vertical = (side: FloatingSide): boolean => side === 'top' || side === 'bottom';
const clamp = (min: number, value: number, max: number): number =>
  Math.max(min, Math.min(value, max));
/** The axis along the anchor's edge, and the length on it. */
const along = (side: FloatingSide) =>
  vertical(side) ? (['x', 'width'] as const) : (['y', 'height'] as const);

function parse(placement: FloatingPlacement): Place {
  const [side, align = 'center'] = placement.split('-') as [FloatingSide, FloatingAlign?];
  return { side, align };
}
const FLIPPED: Record<FloatingAlign, FloatingAlign> = {
  start: 'end',
  center: 'center',
  end: 'start',
};
const flipAlign = ({ side, align }: Place): Place => ({ side, align: FLIPPED[align] });
const opposite = ({ side, align }: Place): Place => ({ side: OPPOSITE[side], align });

export function placeFloating(options: PlaceFloatingOptions): FloatingPlaced {
  const state = withDefaults(options);
  const initial: Place = { side: options.side ?? 'bottom', align: options.align ?? 'center' };
  const place = state.avoidCollisions ? flip(state, initial) : initial;
  const at = reachTinyAnchor(state, place, position(state, place));
  return {
    ...at,
    ...place,
    arrow: arrowOffset(state, place, at),
    ...available(state, place, at),
  };
}

function withDefaults(options: PlaceFloatingOptions): State {
  const pad = options.collisionPadding ?? 0;
  return {
    anchor: options.anchor,
    floating: options.floating,
    boundary: options.boundary,
    sideOffset: options.sideOffset ?? 0,
    alignOffset: options.alignOffset ?? 0,
    avoidCollisions: options.avoidCollisions ?? true,
    fallbackPlacements: options.fallbackPlacements,
    fallbackAxisSideDirection: options.fallbackAxisSideDirection ?? 'none',
    fallbackStrategy: options.fallbackStrategy ?? 'bestFit',
    flipAlignment: options.flipAlignment ?? true,
    arrowPadding: options.arrowPadding ?? 0,
    arrowSize: options.arrowSize ?? 0,
    padding:
      typeof pad === 'number'
        ? { top: pad, right: pad, bottom: pad, left: pad }
        : { top: 0, right: 0, bottom: 0, left: 0, ...pad },
  };
}

/** How far each side of the floating element at `at` is past the boundary, less padding. */
function overflowAt({ boundary, floating, padding }: State, { x, y }: Point): Overflow {
  return {
    top: boundary.y + padding.top - y,
    bottom: y + floating.height - (boundary.y + boundary.height - padding.bottom),
    left: boundary.x + padding.left - x,
    right: x + floating.width - (boundary.x + boundary.width - padding.right),
  };
}

/** `computeCoordsFromPlacement` and `offset`, then `shift` when avoiding collisions. */
function position(state: State, { side, align }: Place): Point {
  const { anchor, floating, sideOffset, alignOffset } = state;
  const [axis, length] = along(side);
  const start = anchor[axis];
  const aligned = {
    start: start + alignOffset,
    center: start + anchor[length] / 2 - floating[length] / 2,
    end: start + anchor[length] - floating[length] - alignOffset,
  }[align];
  const out = {
    top: anchor.y - floating.height - sideOffset,
    bottom: anchor.y + anchor.height + sideOffset,
    left: anchor.x - floating.width - sideOffset,
    right: anchor.x + anchor.width + sideOffset,
  }[side];
  return shift(state, side, vertical(side) ? { x: aligned, y: out } : { x: out, y: aligned });
}

/** Floating UI's `shift` along the anchor's edge, with `limitShift` keeping it touching. */
function shift(state: State, side: FloatingSide, at: Point): Point {
  if (!state.avoidCollisions) return at;
  const { anchor, floating } = state;
  const overflow = overflowAt(state, at);
  const [axis, length] = along(side);
  const [min, max] = axis === 'x' ? (['left', 'right'] as const) : (['top', 'bottom'] as const);
  const kept = clamp(at[axis] + overflow[min], at[axis], at[axis] - overflow[max]);
  const touching = clamp(anchor[axis] - floating[length], kept, anchor[axis] + anchor[length]);
  return { ...at, [axis]: touching };
}

/** Floating UI's `flip`, run after `shift` as Radix orders them. */
function flip(state: State, first: Place): Place {
  const tried: { place: Place; overflows: [number, number, number] }[] = [];
  for (const place of [first, ...fallbacks(state, first)]) {
    const overflow = overflowAt(state, position(state, place));
    const [own, other] = alignmentSides(state, place);
    const overflows = [overflow[place.side], overflow[own], overflow[other]] as const;
    if (overflows.every((amount) => amount <= 0)) return place;
    tried.push({ place, overflows: [...overflows] });
  }
  const sideFits = tried
    .filter((one) => one.overflows[0] <= 0)
    .sort((a, b) => a.overflows[1] - b.overflows[1])[0];
  if (sideFits) return sideFits.place;
  if (state.fallbackStrategy === 'initialPlacement') return first;
  return bestFit(state, first, tried);
}

/** The placement that overflows least, with a bias to the vertical sides for text that reads across. */
function bestFit(state: State, first: Place, tried: { place: Place; overflows: number[] }[]) {
  const sum = (overflows: number[]) => overflows.reduce((total, n) => total + Math.max(n, 0), 0);
  const biased = ({ side }: Place) =>
    state.fallbackAxisSideDirection === 'none' ||
    vertical(side) === vertical(first.side) ||
    vertical(side);
  const best = tried
    .filter((one) => biased(one.place))
    .sort((a, b) => sum(a.overflows) - sum(b.overflows))[0];
  return best ? best.place : first;
}

/** The perpendicular sides `fallbackAxisSideDirection` adds, in its order. */
const PERPENDICULAR = {
  vertical: { start: ['left', 'right'], end: ['right', 'left'] },
  horizontal: { start: ['top', 'bottom'], end: ['bottom', 'top'] },
} as const;

/** The placements `flip` tries after the first. */
function fallbacks(state: State, first: Place): Place[] {
  if (state.fallbackPlacements) return state.fallbackPlacements.map(parse);
  const flipsAlign = first.align !== 'center' && state.flipAlignment;
  const list = flipsAlign
    ? [flipAlign(first), opposite(first), flipAlign(opposite(first))]
    : [opposite(first)];
  const direction = state.fallbackAxisSideDirection;
  if (direction === 'none') return list;
  const sides = PERPENDICULAR[vertical(first.side) ? 'vertical' : 'horizontal'][direction];
  const perpendicular = sides.map((side) => ({ side, align: first.align }));
  return [...list, ...perpendicular, ...(flipsAlign ? perpendicular.map(flipAlign) : [])];
}

/** Floating UI's `getAlignmentSides`: the sides an alignment overflows on, its own first. */
function alignmentSides({ anchor, floating }: State, { side, align }: Place) {
  const [axis, length] = along(side);
  const toward: Record<'start' | 'end', FloatingSide> =
    axis === 'x' ? { start: 'right', end: 'left' } : { start: 'bottom', end: 'top' };
  let own: FloatingSide = align === 'start' ? toward.start : toward.end;
  if (anchor[length] > floating[length]) own = OPPOSITE[own];
  return [own, OPPOSITE[own]] as const;
}

/** How far the arrow's centre may go from the floating element's centre, at least 1px. */
function arrowReach({ floating, arrowSize, arrowPadding }: State, side: FloatingSide): number {
  return Math.max(floating[along(side)[1]] / 2 - arrowSize / 2 - arrowPadding, 1);
}

/** The anchor's centre less the floating element's, along the edge. */
function pointing({ anchor, floating }: State, side: FloatingSide, at: Point): number {
  const [axis, length] = along(side);
  return anchor[axis] + anchor[length] / 2 - (at[axis] + floating[length] / 2);
}

/**
 * `arrow`'s one move: an aligned floating element moves along until its arrow can reach an
 * anchor too small for it, and is shifted again, as Floating UI's reset does.
 */
function reachTinyAnchor(state: State, { side, align }: Place, at: Point): Point {
  const [axis, length] = along(side);
  const centre = pointing(state, side, at);
  const reach = arrowReach(state, side);
  const half = state.floating[length] / 2 - state.arrowSize / 2;
  const padding = Math.min(state.arrowPadding, half - 1);
  const tooSmall = state.anchor[length] / 2 - padding - state.arrowSize / 2 < 0;
  if (align === 'center' || Math.abs(centre) <= reach || !tooSmall) return at;
  return shift(state, side, { ...at, [axis]: at[axis] + centre - Math.sign(centre) * reach });
}

function arrowOffset(state: State, { side }: Place, at: Point): number {
  const reach = arrowReach(state, side);
  return clamp(-reach, pointing(state, side, at), reach);
}

/** Floating UI's `size`, with `shift` on along the edge when avoiding collisions. */
function available(state: State, { side, align }: Place, at: Point) {
  const { floating } = state;
  const overflow = overflowAt(state, at);
  const across = vertical(side);
  const clipWidth = floating.width - overflow.left - overflow.right;
  const clipHeight = floating.height - overflow.top - overflow.bottom;
  const end = align === 'end';
  const heightSide = across ? side : end ? 'top' : 'bottom';
  const widthSide = across ? (end ? 'left' : 'right') : side;
  const room = {
    availableWidth: Math.min(floating.width - overflow[widthSide], clipWidth),
    availableHeight: Math.min(floating.height - overflow[heightSide], clipHeight),
  };
  if (state.avoidCollisions) {
    return across
      ? { ...room, availableWidth: clipWidth }
      : { ...room, availableHeight: clipHeight };
  }
  if (align !== 'center') return room;
  return across
    ? { ...room, availableWidth: floating.width - twice(overflow.left, overflow.right) }
    : { ...room, availableHeight: floating.height - twice(overflow.top, overflow.bottom) };
}

/** Without shift, centred: twice what is left either side of the anchor's centre. */
function twice(a: number, b: number): number {
  return 2 * (a > 0 || b > 0 ? Math.max(a, 0) + Math.max(b, 0) : Math.max(a, b));
}
