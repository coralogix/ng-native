/**
 * How `<overlay-outlet>` animates an overlay in and out. Its template is given `state`, `closed`
 * while it is measured and `open` once it is placed and a frame has been drawn, so a transition or
 * keyframes on it start where the overlay is. Closed, the pane stays drawn until what `closed`
 * started has ended, taking no pointer and hidden from screen readers, and is then removed; one
 * opened again before that turns back from where it got to, in the same pane. Placed again while
 * open, nothing starts over. A tooltip opened while another is drawn takes its place at once.
 */
import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import type { Type } from '@angular/core';
import { Engine } from '@ng-native/fabric';
import { cleanup, fireEvent, render, settle, type FakeFabricNode } from '@ng-native/testing';
import { compileFixture } from './compile.ts';

interface Fixture {
  side: { set(value: string): void };
}
let app: Awaited<ReturnType<typeof render<Fixture>>>;
let engine: Engine;
let time = 1000;

const all = { includeHiddenElements: true };
const find = (id: string): FakeFabricNode | null => app.queryByTestId(id, all);
const node = (id: string): FakeFabricNode => app.getByTestId(id, all);
const opacity = (id: string): unknown => node(id).props['opacity'];
const pane = (id: string): Record<string, unknown> => node(id).parent!.props;
const text = (id: string): unknown => node(id).children[0]?.props['text'];
const count = (id: string): number => app.queryAllByTestId(id, all).length;
const screenReaderFocus = (): unknown[] =>
  app.fabric.commands
    .filter((command) => command.name === 'accessibilityEvent')
    .map((command) => command.node?.props['testID'] ?? command.viewName);

/** The engine's clock moved on by hand, and the frame it lands on committed. */
async function tick(ms: number): Promise<void> {
  time += ms;
  engine.advanceAnimations();
  engine.commit();
  await settle();
}
/** A frame drawn, in real time: the engine's clock stays where it is. */
async function frame(): Promise<void> {
  await wait(20);
  await settle();
}
/** Pressed open, a frame drawn, and its enter run out. */
async function open(id: string): Promise<void> {
  await fireEvent.press(node(id));
  await frame();
  await tick(0);
  await tick(1000);
}

before(async () => {
  const mod = await compileFixture('fixtures/overlay-animations.ts');
  app = await render(mod['OverlayAnimationsFixture'] as Type<Fixture>, { now: () => time });
  engine = app.componentRef.injector.get(Engine);
  app.fabric.frames.set('outlet', { x: 0, y: 0, width: 800, height: 600 });
  app.fabric.frames.set('View', { x: 0, y: 0, width: 80, height: 24 });
  app.fabric.frames.set('p', { x: 380, y: 200, width: 40, height: 20 });
  app.fabric.frames.set('k', { x: 380, y: 300, width: 40, height: 20 });
  app.fabric.frames.set('l', { x: 380, y: 400, width: 40, height: 20 });
  app.fabric.frames.set('a', { x: 100, y: 100, width: 40, height: 40 });
  app.fabric.frames.set('b', { x: 200, y: 100, width: 40, height: 40 });
});

afterEach(async () => {
  for (const trigger of ['p', 'k', 'l']) {
    const state = node(trigger).props['accessibilityState'] as { expanded?: boolean } | undefined;
    if (state?.expanded) await fireEvent.press(node(trigger));
  }
  await fireEvent(node('a'), 'blur');
  await fireEvent(node('b'), 'blur');
  app.instance.side.set('bottom');
  await settle();
  for (let i = 0; i < 4; i++) {
    await tick(1000);
    await frame();
  }
});

after(cleanup);

describe('an overlay animating in', () => {
  it('is given a closed state while it is measured, and open once placed and a frame drawn', async () => {
    await fireEvent.press(node('p'));
    assert.equal(pane('card')['opacity'], 1, 'placed and shown');
    assert.equal(text('card-state'), 'closed bottom center');
    assert.equal(opacity('card'), 0, 'in its closed style');
    await frame();
    assert.equal(text('card-state'), 'open bottom center');
  });

  it('starts its transition from the closed style once placed, not while hidden', async () => {
    await fireEvent.press(node('p'));
    await tick(500);
    assert.equal(opacity('card'), 0, 'no time spent on it before it was placed');
    await frame();
    await tick(0);
    assert.equal(opacity('card'), 0, 'starts at the closed style');
    await tick(100);
    assert.equal(opacity('card'), 0.5, 'half way');
    await tick(100);
    assert.equal(opacity('card'), 1);
  });

  it('moves the screen reader in as it opens', async () => {
    app.fabric.commands.length = 0;
    await open('p');
    assert.deepEqual(screenReaderFocus(), ['done']);
  });

  it('is not started over when it is placed again while open', async () => {
    await open('k');
    assert.equal(opacity('sheet'), 1);
    app.fabric.frames.set('k', { x: 300, y: 320, width: 40, height: 20 });
    await fireEvent(node('k'), 'layout', { x: 300, y: 320, width: 40, height: 20 });
    await frame();
    await tick(0);
    await tick(50);
    assert.equal(pane('sheet')['left'], 300 + 20 - 40, 'moved with the trigger');
    assert.equal(opacity('sheet'), 1, 'its keyframes did not play again');
    app.fabric.frames.set('k', { x: 380, y: 300, width: 40, height: 20 });

    await open('p');
    app.instance.side.set('top');
    await settle();
    await frame();
    await tick(0);
    assert.equal(text('card-state'), 'open top center', 'flipped, still open');
    assert.equal(opacity('card'), 1, 'its transition did not run again');
  });
});

describe('an overlay animating out', () => {
  it('stays drawn until its transition ends, without the pointer or the screen reader', async () => {
    await open('p');
    app.fabric.commands.length = 0;
    await fireEvent.press(node('p'));
    assert.deepEqual(screenReaderFocus(), ['p'], 'the screen reader goes back at once');
    assert.equal(text('card-state'), 'closed bottom center');
    assert.notEqual(pane('card')['pointerEvents'], 'auto', 'takes no pointer');
    assert.equal(pane('card')['importantForAccessibility'], 'no-hide-descendants');
    await tick(0);
    await tick(100);
    assert.equal(opacity('card'), 0.5, 'half way out');
    await tick(99);
    await frame();
    assert.ok(find('card'), 'still drawn a moment before the end');
    await tick(1);
    await frame();
    await frame();
    assert.equal(find('card'), null, 'removed once it ended');
  });

  it('stays drawn until its keyframes end, and not for a spinner in it that never does', async () => {
    await open('k');
    await fireEvent.press(node('k'));
    await tick(0);
    await tick(100);
    assert.equal(opacity('sheet'), 0.5);
    await frame();
    assert.ok(find('sheet'));
    await tick(100);
    await frame();
    await frame();
    assert.equal(find('sheet'), null);
  });

  it("stays drawn until the template's animate.leave ends, without the pointer", async () => {
    await open('l');
    await fireEvent.press(node('l'));
    await frame();
    await tick(0);
    await tick(100);
    assert.equal(opacity('leaf'), 0.5);
    assert.notEqual(pane('leaf')['pointerEvents'], 'auto');
    await tick(100);
    await frame();
    await frame();
    assert.equal(find('leaf'), null);
  });

  it('turns back from where it got to when opened again, in the same pane', async () => {
    await open('p');
    await fireEvent.press(node('p'));
    await tick(0);
    await tick(100);
    assert.equal(opacity('card'), 0.5);
    app.fabric.commands.length = 0;
    await fireEvent.press(node('p'));
    await frame();
    assert.equal(count('card'), 1, 'one pane');
    assert.equal(text('card-state'), 'open bottom center');
    assert.equal(pane('card')['pointerEvents'], 'auto');
    assert.deepEqual(screenReaderFocus(), ['done'], 'and the screen reader moves in again');
    await tick(0);
    assert.equal(opacity('card'), 0.5, 'no jump');
    await tick(50);
    assert.equal(opacity('card'), 0.75);
    await tick(50);
    await frame();
    await frame();
    assert.equal(opacity('card'), 1);
    assert.ok(find('card'), 'and it stays');
  });
});

describe('tooltips animating', () => {
  const focus = (id: string) => fireEvent(node(id), 'topFocus', { focusVisible: true });

  it('takes the place of one still leaving when the next opens within the skip delay', async () => {
    await focus('a');
    await frame();
    await tick(0);
    await tick(100);
    assert.equal(opacity('tip-First'), 1);
    await fireEvent(node('a'), 'blur');
    await tick(0);
    await tick(50);
    assert.equal(opacity('tip-First'), 0.5, 'leaving');
    await fireEvent(node('b'), 'pointerEnter', { pointerType: 'mouse' });
    await settle();
    assert.equal(find('tip-First'), null, 'the leaving one is gone at once');
    assert.ok(find('tip-Second'));
    await frame();
    await tick(0);
    assert.equal(opacity('tip-Second'), 0, 'and the next plays its own enter');
    await tick(100);
    assert.equal(opacity('tip-Second'), 1);
    await fireEvent(node('b'), 'pointerLeave', { pointerType: 'mouse' });
  });

  it('is not cut short by the one taken away at once before it', async () => {
    await focus('a');
    await frame();
    await tick(0);
    await tick(100);
    await fireEvent(node('a'), 'blur');
    await tick(0);
    await tick(50);
    await focus('b');
    await settle();
    assert.equal(find('tip-First'), null);
    await focus('a');
    await frame();
    await tick(0);
    await tick(100);
    await fireEvent(node('a'), 'blur');
    await tick(0);
    await tick(20);
    await frame();
    await frame();
    assert.ok(find('tip-First'), 'drawn again, and leaving on its own clock');
    assert.equal(opacity('tip-First'), 0.8);
  });

  it('takes the place of one open at once', async () => {
    await focus('a');
    await frame();
    await focus('b');
    await settle();
    assert.equal(find('tip-First'), null);
    assert.ok(find('tip-Second'));
  });
});
