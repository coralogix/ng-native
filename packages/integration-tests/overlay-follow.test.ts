/**
 * Where an overlay is drawn while its trigger moves without a render: a scroll view scrolling, which
 * native moves on every frame before JavaScript hears of it. The overlay is moved by the scroll
 * view's offset on the native side, so it is where the trigger is in the frame the trigger moves,
 * and JavaScript only places it again for a change native cannot make, a flip. A tooltip that a
 * scroll closes follows its trigger while it fades. One whose trigger is removed or hidden, and a
 * popover whose trigger is removed, go at once, as Floating UI hides one whose reference is hidden,
 * rather than fading out pointing at nothing.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import type { Type } from '@angular/core';
import { Engine } from '@ng-native/fabric';
import { cleanup, fireEvent, render, settle, type FakeFabricNode } from '@ng-native/testing';
import { compileFixture } from './compile.ts';
import { recorder } from './native-animated.ts';

interface Fixture {
  present: { set(value: boolean): void };
  hidden: { set(value: boolean): void };
}
let app: Awaited<ReturnType<typeof render<Fixture>>>;
let rec: ReturnType<typeof recorder>;
let engine: Engine;
let time = 1000;

const all = { includeHiddenElements: true };
const find = (id: string): FakeFabricNode | null => app.queryByTestId(id, all);
const node = (id: string): FakeFabricNode => app.getByTestId(id, all);
/** The pane around `id`: the view the layer places. */
const pane = (id: string): FakeFabricNode => node(id).parent!;

/**
 * Where native draws the pane around `id` with the scroll view at `scroll`: its committed top and
 * left, moved by what native's graph for it comes to at that offset.
 */
function drawn(id: string, scroll: number): { x: number; y: number } {
  const view = pane(id);
  const moved = (rec.drawn(view.reactTag, { scroll })['transform'] ?? []) as Record<
    string,
    number
  >[];
  const by = (key: string) => moved.reduce((sum, entry) => sum + (entry[key] ?? 0), 0);
  return {
    x: (view.props['left'] as number) + by('translateX'),
    y: (view.props['top'] as number) + by('translateY'),
  };
}

type Tree = { props?: Record<string, unknown>; childList?: Tree[]; children?: Tree[] };
/** The engine's node with `testID` `id`, for listening on it as an app would. */
function engineNode(at: Tree, id: string): Tree | null {
  if (at.props?.['testID'] === id) return at;
  for (const child of at.childList ?? at.children ?? []) {
    const found = engineNode(child, id);
    if (found) return found;
  }
  return null;
}

async function tick(ms: number): Promise<void> {
  time += ms;
  engine.advanceAnimations();
  engine.commit();
  await settle();
}
async function frame(): Promise<void> {
  await wait(20);
  await settle();
}
/** Opened, placed, a frame drawn, and its enter run out. */
async function opened(): Promise<void> {
  await frame();
  await tick(0);
  await tick(200);
}
async function hover(id: string): Promise<void> {
  await fireEvent(node(id), 'pointerEnter', { pointerType: 'mouse' });
  await wait(5);
  await opened();
}
/** The scroll view scrolled to `y`, as JavaScript hears it, with `trigger` moved to match. */
async function scrolled(y: number, trigger: string, at: number): Promise<void> {
  app.fabric.frames.set(trigger, { x: 100, y: at, width: 40, height: 20 });
  await fireEvent.scroll(node('scroller'), { contentOffset: { x: 0, y } });
  await settle();
}

beforeEach(async () => {
  rec = recorder();
  const mod = await compileFixture('fixtures/overlay-follow.ts');
  app = await render(mod['OverlayFollowFixture'] as Type<Fixture>, {
    now: () => time,
    nativeAnimated: rec.native,
  });
  engine = app.componentRef.injector.get(Engine);
  app.fabric.frames.set('overlays', { x: 0, y: 0, width: 800, height: 600 });
  app.fabric.frames.set('scroller', { x: 0, y: 0, width: 800, height: 600 });
  app.fabric.frames.set('View', { x: 0, y: 0, width: 80, height: 24 });
  for (const id of ['s', 't', 'x', 'q', 'h']) {
    app.fabric.frames.set(id, { x: 100, y: 300, width: 40, height: 20 });
  }
});

afterEach(cleanup);

describe('an overlay at a trigger in a scroll view', () => {
  it('is moved with the trigger in the frame native scrolls, before JavaScript hears of it', async () => {
    await fireEvent.press(node('s'));
    await opened();
    // Above the trigger, centred: 300 less its 24 high, and 120 less half its 80 wide.
    assert.deepEqual(drawn('card', 0), { x: 80, y: 276 });
    assert.deepEqual(drawn('card', 40), { x: 80, y: 236 }, 'native moves it with the scroll');
    await scrolled(40, 's', 260);
    assert.deepEqual(drawn('card', 40), { x: 80, y: 236 }, 'and JavaScript hearing of it agrees');
    assert.deepEqual(drawn('card', 70), { x: 80, y: 206 }, 'native going on ahead of it');
    // Up against the window's top it flips below, which only JavaScript can do.
    await scrolled(290, 's', 10);
    assert.deepEqual(drawn('card', 290), { x: 80, y: 30 });
    assert.deepEqual(drawn('card', 300), { x: 80, y: 20 });
  });

  it('commits where native moved it with each scroll event, so measuring it mid-scroll agrees', async () => {
    await fireEvent.press(node('s'));
    await opened();
    // The shadow tree, which measuring reads: its top less the transform committed with it.
    const committed = () =>
      (pane('card').props['top'] as number) +
      ((pane('card').props['transform'] ?? []) as Record<string, number>[]).reduce(
        (sum, entry) => sum + (entry['translateY'] ?? 0),
        0,
      );
    // Mid-scroll, with no pause: each event moves it in the shadow tree as native draws it.
    await scrolled(40, 's', 260);
    assert.equal(committed(), 236, 'after the first scroll event');
    await scrolled(55, 's', 245);
    assert.equal(committed(), 221, 'after the next, still moving');
    assert.deepEqual(drawn('card', 55), { x: 80, y: 221 }, 'where native draws it');
    // In the scroll event itself, before any render: a listener measuring it has it already.
    const scroller = engineNode(app.componentRef.location.nativeElement, 'scroller')!;
    let inEvent: number | null = null;
    const stop = engine.setEventListener(
      scroller as never,
      'topScroll',
      () => (inEvent = committed()),
    );
    await fireEvent.scroll(node('scroller'), { contentOffset: { x: 0, y: 65 } });
    stop();
    assert.equal(inEvent, 211, 'committed in the scroll event, for a listener after it');
    await scrolled(0, 's', 300);
    assert.equal(committed(), 276, 'back where it opened');
    assert.equal(pane('card').props['transform'] ?? null, null, 'with no transform left committed');
  });

  it('places it from the offset the scroll says, not a measure that may lag it', async () => {
    await fireEvent.press(node('s'));
    await opened();
    await scrolled(40, 's', 260);
    // The trigger's frame not yet moved to match: the shadow tree behind the scroll event.
    await fireEvent.scroll(node('scroller'), { contentOffset: { x: 0, y: 50 } });
    await settle();
    assert.deepEqual(drawn('card', 50), { x: 80, y: 226 });
  });

  it('hides while the trigger is scrolled out, with hide when detached', async () => {
    await fireEvent.press(node('s'));
    await opened();
    await scrolled(40, 's', 260);
    assert.equal(pane('card').props['opacity'], 1);
    await scrolled(330, 's', -30);
    assert.equal(pane('card').props['opacity'], 0);
    await scrolled(0, 's', 300);
    assert.equal(pane('card').props['opacity'], 1);
  });

  it('starts from where the scroll view already is when it opens', async () => {
    await scrolled(100, 's', 200);
    await fireEvent.press(node('s'));
    await opened();
    assert.deepEqual(drawn('card', 100), { x: 80, y: 176 });
    assert.deepEqual(drawn('card', 120), { x: 80, y: 156 });
  });

  it('follows the trigger while a tooltip the scroll closed fades out', async () => {
    await hover('t');
    assert.deepEqual(drawn('tip-Scrolls', 0), { x: 80, y: 276 });
    await scrolled(40, 't', 260);
    await tick(0);
    await tick(50);
    assert.ok(find('tip-Scrolls'), 'still fading out');
    assert.deepEqual(drawn('tip-Scrolls', 40), { x: 80, y: 236 });
    assert.deepEqual(drawn('tip-Scrolls', 60), { x: 80, y: 216 });
  });
});

describe('an overlay whose trigger goes', () => {
  it('is gone at once when a tooltip trigger is removed, with no fade pointing at nothing', async () => {
    await hover('x');
    assert.ok(find('tip-Removed'));
    app.instance.present.set(false);
    await settle();
    assert.equal(find('tip-Removed'), null);
  });

  it('is gone at once when a tooltip trigger is hidden', async () => {
    await hover('h');
    assert.ok(find('tip-Hidden'));
    app.instance.hidden.set(true);
    await settle();
    assert.equal(find('tip-Hidden'), null);
  });

  it('is gone at once when a popover trigger is removed', async () => {
    await fireEvent.press(node('q'));
    await opened();
    assert.ok(find('card'));
    app.instance.present.set(false);
    await settle();
    assert.equal(find('card'), null);
  });
});
