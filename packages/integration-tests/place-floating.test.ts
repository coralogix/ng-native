/**
 * `placeFloating`, the placement maths behind the app-drawn tooltip and popover, as a pure
 * function. Its expected values are what Floating UI's `computePosition` gives with the middleware
 * Radix's Popper uses (`offset`, `shift` with `limitShift`, `flip`, `size`, `arrow`), worked out
 * by hand from Floating UI's source for each row.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { placeFloating, type PlaceFloatingOptions } from '@ng-native/components';

const boundary = { x: 0, y: 0, width: 800, height: 600 };
const floating = { width: 100, height: 30 };
/** 40 by 20, in the middle of the window. */
const middle = { x: 380, y: 290, width: 40, height: 20 };

function place(options: Partial<PlaceFloatingOptions>) {
  return placeFloating({ anchor: middle, floating, boundary, ...options });
}

describe('placeFloating', () => {
  it('defaults to below the anchor, centred, as Floating UI does', () => {
    const placed = place({});
    assert.deepEqual(
      { x: placed.x, y: placed.y, side: placed.side, align: placed.align, arrow: placed.arrow },
      { x: 350, y: 310, side: 'bottom', align: 'center', arrow: 0 },
    );
  });

  // Each of the twelve placements: [side, align, x, y, arrow].
  const twelve = [
    ['top', 'start', 380, 260, -30],
    ['top', 'center', 350, 260, 0],
    ['top', 'end', 320, 260, 30],
    ['bottom', 'start', 380, 310, -30],
    ['bottom', 'center', 350, 310, 0],
    ['bottom', 'end', 320, 310, 30],
    ['left', 'start', 280, 290, -5],
    ['left', 'center', 280, 285, 0],
    ['left', 'end', 280, 280, 5],
    ['right', 'start', 420, 290, -5],
    ['right', 'center', 420, 285, 0],
    ['right', 'end', 420, 280, 5],
  ] as const;
  for (const [side, align, x, y, arrow] of twelve) {
    it(`places ${side} ${align}`, () => {
      const placed = place({ side, align });
      assert.deepEqual(
        { x: placed.x, y: placed.y, side: placed.side, align: placed.align, arrow: placed.arrow },
        { x, y, side, align, arrow },
      );
    });
  }

  it('moves out by sideOffset on every side', () => {
    assert.equal(place({ side: 'top', sideOffset: 8 }).y, 260 - 8);
    assert.equal(place({ side: 'bottom', sideOffset: 8 }).y, 310 + 8);
    assert.equal(place({ side: 'left', sideOffset: 8 }).x, 280 - 8);
    assert.equal(place({ side: 'right', sideOffset: 8 }).x, 420 + 8);
  });

  it('moves along by alignOffset, inward at end, and not at all when centred', () => {
    assert.equal(place({ side: 'bottom', align: 'start', alignOffset: 5 }).x, 385);
    assert.equal(place({ side: 'bottom', align: 'end', alignOffset: 5 }).x, 315);
    assert.equal(place({ side: 'bottom', align: 'center', alignOffset: 5 }).x, 350);
    assert.equal(place({ side: 'right', align: 'start', alignOffset: 5 }).y, 295);
  });

  it('flips to the opposite side at each edge of the window', () => {
    const at = (x: number, y: number) => ({ x, y, width: 40, height: 20 });
    assert.deepEqual(
      [
        place({ side: 'bottom', anchor: at(380, 570) }),
        place({ side: 'top', anchor: at(380, 10) }),
        place({ side: 'left', anchor: at(10, 290) }),
        place({ side: 'right', anchor: at(750, 290) }),
      ].map(({ side, x, y }) => ({ side, x, y })),
      [
        { side: 'top', x: 350, y: 540 },
        { side: 'bottom', x: 350, y: 30 },
        { side: 'right', x: 50, y: 285 },
        { side: 'left', x: 650, y: 285 },
      ],
    );
  });

  it('keeps the side when the floating element just fits, padding included', () => {
    assert.equal(place({ side: 'top', anchor: { ...middle, y: 30 } }).side, 'top');
    assert.equal(
      place({ side: 'top', anchor: { ...middle, y: 30 }, collisionPadding: 1 }).side,
      'bottom',
    );
  });

  it('flips the alignment too, after the opposite side, when flipAlignment is on', () => {
    // Off the right of the window: shift cannot pull it back past the anchor (limitShift).
    const anchor = { x: 900, y: 570, width: 40, height: 20 };
    assert.equal(place({ side: 'bottom', align: 'start', anchor }).side, 'top');
    assert.equal(place({ side: 'bottom', align: 'start', anchor }).align, 'end');
    assert.equal(
      place({ side: 'bottom', align: 'start', anchor, flipAlignment: false }).align,
      'start',
    );
  });

  it('tries the perpendicular sides with fallbackAxisSideDirection', () => {
    // A band too short for the floating element above or below the anchor.
    const band = { x: 0, y: 0, width: 800, height: 100 };
    const anchor = { x: 380, y: 40, width: 40, height: 20 };
    const tall = { width: 100, height: 50 };
    const options = { boundary: band, anchor, floating: tall, side: 'top' as const };
    assert.equal(place({ ...options, fallbackAxisSideDirection: 'end' }).side, 'right');
    assert.equal(place({ ...options, fallbackAxisSideDirection: 'start' }).side, 'left');
    // 'none' leaves only top and bottom, which overflow by 10 each: the best fit is the first.
    assert.equal(place(options).side, 'top');
  });

  it('tries fallbackPlacements in order instead of the default ones', () => {
    const anchor = { ...middle, y: 5 };
    assert.equal(
      place({ side: 'top', anchor, fallbackPlacements: ['left', 'right'] }).side,
      'left',
    );
    assert.equal(
      place({ side: 'top', anchor, fallbackPlacements: ['right-start', 'left'] }).side,
      'right',
    );
    assert.equal(
      place({ side: 'top', anchor, fallbackPlacements: ['right-start', 'left'] }).align,
      'start',
    );
  });

  it('falls back to the best fit, or the first placement, when none fits', () => {
    // Taller than the window: every side overflows.
    const huge = { width: 100, height: 700 };
    const anchor = { ...middle, y: 100 };
    assert.equal(place({ side: 'top', anchor, floating: huge }).side, 'bottom');
    assert.equal(
      place({ side: 'top', anchor, floating: huge, fallbackStrategy: 'initialPlacement' }).side,
      'top',
    );
  });

  it('keeps to the vertical sides for the best fit when trying the perpendicular ones', () => {
    // Nothing fits; the right overflows least in all, but text reads across, so top wins.
    const band = { x: 0, y: 0, width: 300, height: 60 };
    const anchor = { x: 130, y: 20, width: 40, height: 20 };
    const floating = { width: 160, height: 100 };
    const options = { boundary: band, anchor, floating, side: 'top' as const };
    assert.equal(place({ ...options, fallbackAxisSideDirection: 'end' }).side, 'top');
  });

  it('prefers a placement whose side fits, with the least overflow along, before the best fit', () => {
    const anchor = { x: 900, y: 290, width: 40, height: 20 };
    const placed = place({ side: 'top', align: 'start', anchor, flipAlignment: false });
    assert.equal(placed.side, 'top');
  });

  it('shifts inside the window along the edge it is on, by collisionPadding', () => {
    const left = { x: 0, y: 290, width: 40, height: 20 };
    assert.equal(place({ side: 'top', anchor: left }).x, 0);
    assert.equal(place({ side: 'top', anchor: left, collisionPadding: 8 }).x, 8);
    const right = { x: 760, y: 290, width: 40, height: 20 };
    assert.equal(place({ side: 'bottom', anchor: right, collisionPadding: 8 }).x, 692);
    const top = { x: 380, y: 0, width: 40, height: 20 };
    assert.equal(place({ side: 'right', anchor: top, collisionPadding: 8 }).y, 8);
    const bottom = { x: 380, y: 580, width: 40, height: 20 };
    assert.equal(place({ side: 'left', anchor: bottom, collisionPadding: 8 }).y, 562);
  });

  it('takes collisionPadding per side', () => {
    const left = { x: 0, y: 290, width: 40, height: 20 };
    assert.equal(place({ side: 'top', anchor: left, collisionPadding: { left: 12 } }).x, 12);
    assert.equal(place({ side: 'top', anchor: left, collisionPadding: { right: 12 } }).x, 0);
  });

  it('keeps the floating element touching the anchor when shifting (limitShift)', () => {
    // The anchor is off the left edge: shift stops where the floating element's end meets its start.
    const off = { x: -200, y: 290, width: 40, height: 20 };
    assert.equal(place({ side: 'bottom', anchor: off }).x, -160);
  });

  it('points the arrow at the anchor when shifted, clamped by arrowPadding and arrowSize', () => {
    const left = { x: 0, y: 290, width: 40, height: 20 };
    assert.equal(place({ side: 'top', anchor: left, collisionPadding: 8 }).arrow, 20 - 58);
    const tiny = { x: 0, y: 290, width: 10, height: 20 };
    // Clamped to the floating element's end: no arrowPadding, no arrowSize.
    assert.equal(place({ side: 'top', anchor: tiny, collisionPadding: 8 }).arrow, -50);
    assert.equal(
      place({ side: 'top', anchor: tiny, collisionPadding: 8, arrowPadding: 10 }).arrow,
      -40,
    );
    assert.equal(
      place({ side: 'top', anchor: tiny, collisionPadding: 8, arrowPadding: 10, arrowSize: 12 })
        .arrow,
      -34,
    );
    // Along the vertical edge for a side placement.
    const high = { x: 380, y: 0, width: 40, height: 10 };
    assert.equal(place({ side: 'right', anchor: high }).arrow, 5 - 15);
  });

  it('leaves the arrow 1px to move when the padding would take all of it, as Floating UI does', () => {
    const narrow = { width: 20, height: 30 };
    const tiny = { x: 0, y: 290, width: 10, height: 20 };
    assert.equal(
      place({ side: 'top', anchor: tiny, floating: narrow, arrowPadding: 20 }).arrow,
      -1,
    );
  });

  it('moves an aligned floating element along so its arrow reaches a tiny anchor', () => {
    const tiny = { x: 380, y: 290, width: 4, height: 20 };
    const options = {
      side: 'bottom',
      align: 'start',
      anchor: tiny,
      arrowPadding: 10,
      arrowSize: 10,
    } as const;
    const placed = place(options);
    assert.deepEqual({ x: placed.x, arrow: placed.arrow }, { x: 367, arrow: -35 });
    // An anchor wide enough for the arrow leaves it where `start` put it.
    assert.equal(place({ ...options, anchor: { ...tiny, width: 40 } }).x, 380);
  });

  it('does not flip or shift with avoidCollisions off', () => {
    const corner = { x: 0, y: 580, width: 40, height: 20 };
    const placed = place({ side: 'bottom', anchor: corner, avoidCollisions: false });
    assert.deepEqual(
      { side: placed.side, x: placed.x, y: placed.y },
      { side: 'bottom', x: -30, y: 600 },
    );
  });

  it('gives the room there is for the floating element, as Floating UI size does', () => {
    const below = place({ side: 'bottom', collisionPadding: 8 });
    assert.equal(below.availableHeight, 600 - 8 - 310);
    assert.equal(below.availableWidth, 800 - 16);
    const right = place({ side: 'right', sideOffset: 4 });
    assert.equal(right.availableWidth, 800 - 424);
    assert.equal(right.availableHeight, 600);
    // Without shift, centred: what is left either side of the anchor's centre, twice.
    const near = { x: 20, y: 290, width: 40, height: 20 };
    const free = place({ side: 'bottom', anchor: near, avoidCollisions: false });
    assert.equal(free.availableWidth, 100 - 2 * 10);
  });

  it('places within a boundary that does not start at the origin, such as a safe area', () => {
    const safe = { x: 0, y: 59, width: 393, height: 759 };
    const top = { x: 20, y: 70, width: 40, height: 20 };
    const placed = place({ side: 'top', anchor: top, boundary: safe });
    assert.deepEqual(
      { side: placed.side, x: placed.x, y: placed.y },
      { side: 'bottom', x: 0, y: 90 },
    );
  });
});
