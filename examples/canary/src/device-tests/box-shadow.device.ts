import { Component } from '@angular/core';
import { View } from '@ng-native/components';
import { colorsAt, render, screen } from '@ng-native/testing/device';
import { expect, it } from 'vitest';

// A card with a drop shadow and a ring, and one with an inset shadow, on white.
@Component({
  selector: 'test-box-shadow',
  imports: [View],
  template: `
    <view testID="page" style="width: 300px; height: 300px; background-color: white">
      <view
        style="position: absolute; left: 50px; top: 50px; width: 100px; height: 60px;
          background-color: blue; box-shadow: 0 16px 36px rgba(0, 0, 0, 0.4), 0 0 0 4px red"
      ></view>
      <view
        style="position: absolute; left: 50px; top: 200px; width: 100px; height: 60px;
          background-color: white; box-shadow: inset 0 0 0 6px blue"
      ></view>
    </view>
  `,
})
class BoxShadow {}

it('shows box shadows in a screenshot', async () => {
  await render(BoxShadow);
  const [card, ring, below, away, inset, middle] = await colorsAt(screen.getByTestId('page'), [
    { x: 100, y: 80 },
    // 2 points outside the card's left edge, inside the 4 point ring.
    { x: 48, y: 80 },
    // 16 points below the card, where the drop shadow falls and the ring does not reach.
    { x: 100, y: 126 },
    { x: 280, y: 280 },
    // 3 points inside the second card's edge, in the inset shadow, and its middle.
    { x: 53, y: 230 },
    { x: 100, y: 230 },
  ]);
  // Each colour is [red, green, blue, alpha], in the display's colours, where pure blue reads 245.
  const blue = (c: readonly number[] | undefined) => c![0]! < 15 && c![1]! < 15 && c![2]! > 230;
  expect(blue(card)).toBe(true);
  // Red, under the drop shadow's edge: the first shadow listed is drawn on top.
  expect(ring![0]! - ring![1]!).toBeGreaterThan(128);
  // Grey at the edge of the box the drop shadow is cast from, about 0.8 of white on screen.
  expect(below![1]).toBeGreaterThan(199);
  expect(below![1]).toBeLessThan(230);
  expect(away).toEqual([255, 255, 255, 1]);
  expect(blue(inset)).toBe(true);
  expect(middle).toEqual([255, 255, 255, 1]);
});
