import { measure, press, render, screen } from '@ng-native/testing/device';
import { describe, expect, it } from 'vitest';
import {
  CASES,
  OverlayCases,
  OverlayScroll,
  boundaryOf,
  cardPlaced,
  check,
  open,
  placed,
  popoverOffsets,
  until,
} from '../overlay-cases.ts';

describe('a tooltip drawn by the app', () => {
  for (const one of CASES) {
    it(`is placed as placeFloating says: ${one.name}`, async () => {
      const { instance } = await render(OverlayCases);
      const options = await open(instance, one);
      const measured = check(one, options, boundaryOf(instance));
      const failed = Object.entries(measured.checks).filter(([, c]) => !c.pass);
      expect(failed, JSON.stringify(measured)).toEqual([]);
    });
  }
});

describe('a tooltip closing', () => {
  it('closes when its trigger is hidden while open', async () => {
    const { instance } = await render(OverlayCases);
    await open(instance, {
      name: 'hidden',
      at: 'center',
      options: () => ({ side: 'top' }),
      expect: { side: 'top' },
    });
    expect(screen.queryByTestId('tip', { includeHiddenElements: true })).not.toBeNull();
    instance.hidden.set(true);
    await until(() => screen.queryByTestId('tip', { includeHiddenElements: true }) === null);
    expect(screen.queryByTestId('tip', { includeHiddenElements: true })).toBeNull();
  });
});

describe('a popover drawn by the app', () => {
  it('opens on a press, below the trigger and centred, and no tooltip opens', async () => {
    const { instance } = await render(OverlayCases);
    await open(instance, {
      name: 'press',
      at: 'center',
      options: () => ({ side: 'bottom' }),
      expect: { side: 'bottom' },
    });
    instance.tip().hide();
    await placed();
    await press(screen.getByTestId('anchor'));
    await cardPlaced();
    const { gap, centre } = popoverOffsets();
    expect(Math.abs(gap - 8)).toBeLessThanOrEqual(1);
    expect(Math.abs(centre)).toBeLessThanOrEqual(1);
    expect(screen.queryByTestId('tip', { includeHiddenElements: true })).toBeNull();
  });

  it('follows its trigger as the scroll view scrolls', async () => {
    const { instance } = await render(OverlayScroll);
    instance.popover().open();
    await cardPlaced();
    const before = popoverOffsets();
    instance.scroller().scrollTo({ y: 100, animated: false });
    await until(() => Math.abs(measure(screen.getByTestId('anchor'))!.y - before.anchor.y) > 50);
    // Native moves the card as it scrolls; the shadow tree measuring reads has it there once the
    // scroll pauses, as it has a sticky header.
    await new Promise((resolve) => setTimeout(resolve, 100));
    await cardPlaced();
    const after = popoverOffsets();
    expect(after.anchor.y).toBeLessThan(before.anchor.y - 50);
    expect(Math.abs(after.gap - 8)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.centre)).toBeLessThanOrEqual(1);
  });
});
