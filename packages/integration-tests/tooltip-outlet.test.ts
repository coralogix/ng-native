/**
 * `[tooltipTrigger]` and `<tooltip-outlet>`: a tooltip the app draws with its own template and
 * CSS, as a design system's is, where the `tooltip` prop is AppKit's. It opens after the outlet's
 * delay on hover, at once on a focus the keyboard moved and on a hover soon after another closed,
 * and closes on leave, blur and press. The outlet places it on the asked side of the trigger, flips
 * it when that side would leave the window and keeps it inside along the other axis. The text is
 * the trigger's accessibility hint.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import type { Type } from '@angular/core';
import { cleanup, fireEvent, render, settle, type FakeFabricNode } from '@ng-native/testing';
import { compileFixture } from './compile.ts';

type Fixture = { words: { set(value: string): void } };
let app: Awaited<ReturnType<typeof render<Fixture>>>;
const node = (id: string): FakeFabricNode => app.getByTestId(id);
const shown = (): FakeFabricNode | null => app.queryByTestId('bubble');
const text = (id: string): unknown => node(id).children[0]?.props['text'];
const mouse = { pointerType: 'mouse' };

async function hover(id: string): Promise<void> {
  await fireEvent(node(id), 'pointerEnter', mouse);
  await settle();
}
async function leave(id: string): Promise<void> {
  await fireEvent(node(id), 'pointerLeave', mouse);
  await settle();
}
/** Past the fixture's 40ms open delay. */
async function afterDelay(): Promise<void> {
  await wait(80);
  await settle();
}
/** The props of the view the outlet positions, around the app's bubble. */
const placed = (): Record<string, unknown> => node('bubble').parent!.props;

before(async () => {
  const mod = await compileFixture('fixtures/tooltip-outlet.ts');
  app = await render(mod['TooltipOutletFixture'] as Type<Fixture>);
  // The outlet fills an 800x600 window; the bubble's wrapper, the one unnamed view, is 80x24.
  app.fabric.frames.set('outlet', { x: 0, y: 0, width: 800, height: 600 });
  app.fabric.frames.set('View', { x: 0, y: 0, width: 80, height: 24 });
  // The app's view inside it, smaller by its margin: the wrapper is what is placed.
  app.fabric.frames.set('bubble', { x: 6, y: 6, width: 68, height: 12 });
  app.fabric.frames.set('a', { x: 300, y: 100, width: 40, height: 40 });
  app.fabric.frames.set('b', { x: 0, y: 300, width: 40, height: 40 });
});

beforeEach(async () => {
  await leave('a');
  await leave('b');
  await wait(200); // past the skip window
});

after(cleanup);

describe('a tooltip drawn by the app', () => {
  it('gives the trigger its text as the accessibility hint, and follows the binding', async () => {
    assert.equal(node('a').props['accessibilityHint'], 'Hide the sidebar');
    assert.equal(node('b').props['accessibilityHint'], 'Close');
    app.instance.words.set('Close the window');
    await settle();
    assert.equal(node('b').props['accessibilityHint'], 'Close the window');
    app.instance.words.set('Close');
    await settle();
  });

  it('opens on hover only after the delay, with the trigger text, and closes on leave', async () => {
    await hover('a');
    assert.equal(shown(), null);
    await afterDelay();
    assert.equal(text('words'), 'Hide the sidebar');
    await leave('a');
    assert.equal(shown(), null);
  });

  it('does not open when the pointer leaves before the delay', async () => {
    await hover('a');
    await leave('a');
    await afterDelay();
    assert.equal(shown(), null);
  });

  it('places the bubble on the asked side, centred on the trigger', async () => {
    await hover('a');
    await afterDelay();
    assert.equal(text('side'), 'bottom');
    assert.equal(placed()['left'], 300 + 20 - 40);
    assert.equal(placed()['top'], 140);
    assert.equal(placed()['opacity'], 1);
    assert.equal(text('arrow'), '0');
  });

  it('flips to the other side when the asked one leaves the window', async () => {
    app.fabric.frames.set('a', { x: 300, y: 570, width: 40, height: 30 });
    try {
      await hover('a');
      await afterDelay();
      assert.equal(text('side'), 'top');
      assert.equal(placed()['top'], 570 - 24);
    } finally {
      app.fabric.frames.set('a', { x: 300, y: 100, width: 40, height: 40 });
    }
  });

  it('flips down from the top edge of the window', async () => {
    app.fabric.frames.set('b', { x: 300, y: 10, width: 40, height: 40 });
    try {
      await hover('b');
      await afterDelay();
      assert.equal(text('side'), 'bottom');
      assert.equal(placed()['top'], 50);
    } finally {
      app.fabric.frames.set('b', { x: 0, y: 300, width: 40, height: 40 });
    }
  });

  it('keeps the asked side when the bubble just fits against the edge', async () => {
    app.fabric.frames.set('b', { x: 300, y: 24, width: 40, height: 40 });
    try {
      await hover('b');
      await afterDelay();
      assert.equal(text('side'), 'top');
      assert.equal(placed()['top'], 0);
      await leave('b');
      await wait(200);
      app.fabric.frames.set('a', { x: 300, y: 536, width: 40, height: 40 });
      await hover('a');
      await afterDelay();
      assert.equal(text('side'), 'bottom');
      assert.equal(placed()['top'], 576);
    } finally {
      app.fabric.frames.set('a', { x: 300, y: 100, width: 40, height: 40 });
      app.fabric.frames.set('b', { x: 0, y: 300, width: 40, height: 40 });
    }
  });

  it('is drawn but not shown until it can be measured', async () => {
    app.fabric.frames.delete('View');
    try {
      await hover('a');
      await afterDelay();
      // Hidden, as a query sees it: no opacity and no touches.
      assert.equal(shown(), null);
      const bubble = app.getByTestId('bubble', { includeHiddenElements: true });
      assert.equal(bubble.parent!.props['opacity'], 0);
    } finally {
      app.fabric.frames.set('View', { x: 0, y: 0, width: 80, height: 24 });
    }
  });

  it('stays inside the window along the other axis', async () => {
    await hover('b');
    await afterDelay();
    assert.equal(text('side'), 'top');
    assert.equal(placed()['left'], 0);
    assert.equal(placed()['top'], 300 - 24);
    // Kept 20px right of centred, so the arrow moves 20px back to the trigger's middle.
    assert.equal(text('arrow'), '-20');
  });

  it('opens at once on a hover soon after another closed, and with the delay again later', async () => {
    await hover('a');
    await afterDelay();
    await leave('a');
    await hover('b');
    assert.equal(text('words'), 'Close');
    await leave('b');
    await wait(200);
    await hover('a');
    assert.equal(shown(), null);
  });

  it('moves at once to a trigger entered while another is open, and stays when another leaves', async () => {
    await hover('a');
    await afterDelay();
    await hover('b');
    assert.equal(text('words'), 'Close');
    await leave('a');
    assert.equal(text('words'), 'Close');
  });

  it('does not open for a finger', async () => {
    await fireEvent(node('a'), 'pointerEnter', { pointerType: 'touch' });
    await afterDelay();
    assert.equal(shown(), null);
  });

  it('opens at once on a keyboard focus, not on a click focus, and closes on blur', async () => {
    // By name with `top`, so the payload reaches the event: `fireEvent.focus` sends none.
    await fireEvent(node('b'), 'topFocus', { focusVisible: false });
    await settle();
    await afterDelay();
    assert.equal(shown(), null);
    await fireEvent(node('b'), 'blur');
    await fireEvent(node('b'), 'topFocus', { focusVisible: true });
    await settle();
    assert.equal(text('words'), 'Close');
    await fireEvent(node('b'), 'blur');
    await settle();
    assert.equal(shown(), null);
  });

  it('closes on a press, and does not open again until the pointer comes back', async () => {
    await hover('b');
    await afterDelay();
    await fireEvent(node('b'), 'touchStart', { touches: [], changedTouches: [] });
    await settle();
    assert.equal(shown(), null);
    await afterDelay();
    assert.equal(shown(), null);
  });
});
