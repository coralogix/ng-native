/**
 * `Overlays`, `[tooltipTrigger]` and `[popoverTrigger]`: overlays the app draws with its
 * own templates and CSS at an element, placed by `placeFloating` inside the window less its safe
 * area and placed again while open. A tooltip opens after `Overlays.openDelay` on hover (or the
 * trigger's own), at once on a focus the keyboard moved and on a hover soon after another closed,
 * stays while the pointer moves onto it, and closes on leave, Escape, blur, press and a scroll of a
 * scroll view the trigger is in. A popover toggles on a press, closes on a press outside, Escape
 * and its template's `close`, moves focus into itself and back, and can be controlled.
 */
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import type { Type } from '@angular/core';
import {
  AppState,
  Menus,
  SafeArea,
  type AppStatus,
  type NativeMenuEvent,
  type NativeMenus,
  type NativeShortcut,
} from '@ng-native/device';
import { cleanup, fireEvent, render, settle, type FakeFabricNode } from '@ng-native/testing';
import { compileFixture } from './compile.ts';

interface Fixture {
  hidden: { set(value: boolean): void };
  aroundHidden: { set(value: boolean): void };
  present: { set(value: boolean): void };
  dialog: { set(value: boolean): void };
  words: { set(value: string): void };
  disabled: { set(value: boolean): void };
  openDelay: { set(value: number | undefined): void };
  unhoverable: { set(value: boolean): void };
  side: { set(value: string): void };
  align: { set(value: string): void };
  sideOffset: { set(value: number): void };
  padding: { set(value: number): void };
  field: { set(value: boolean): void };
  controlled: { set(value: boolean): void };
  asked: boolean[];
}
let app: Awaited<ReturnType<typeof render<Fixture>>>;
let shortcuts: readonly NativeShortcut[] = [];
const listeners = new Set<(event: NativeMenuEvent) => void>();
const menus: NativeMenus = {
  menuBar: false,
  appName: 'Overlays',
  setMenuBar: () => {},
  setShortcuts: (list) => void (shortcuts = list),
  subscribe: (listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

let appStatus: (status: AppStatus) => void = () => {};
const appState = {
  current: (): AppStatus => 'active',
  subscribe: (listener: (status: AppStatus) => void) => {
    appStatus = listener;
    return () => {};
  },
};

// A tooltip is hidden from screen readers, so from the queries too unless they are told.
const all = { includeHiddenElements: true };
const node = (id: string): FakeFabricNode => app.getByTestId(id, all);
/** The overlay holding `id`, while it is drawn and shown. */
const shown = (id = 'bubble'): FakeFabricNode | null => {
  const found = app.queryByTestId(id, all);
  return found && found.parent!.props['opacity'] === 1 ? found : null;
};
const text = (id: string): unknown => node(id).children[0]?.props['text'];
const mouse = { pointerType: 'mouse' };
const window = { x: 0, y: 0, width: 800, height: 600 };
const frames = {
  a: { x: 300, y: 100, width: 40, height: 40 },
  b: { x: 0, y: 300, width: 40, height: 40 },
  p: { x: 380, y: 200, width: 40, height: 20 },
  c: { x: 380, y: 400, width: 40, height: 20 },
  s: { x: 100, y: 100, width: 40, height: 20 },
};
/** The view the layer places, around the app's template: 80 by 24. */
const pane = { x: 0, y: 0, width: 80, height: 24 };

async function hover(id: string): Promise<void> {
  await fireEvent(node(id), 'pointerEnter', mouse);
  await settle();
}
/** Pressed open, and a frame drawn, which is when it takes the pointer and focus moves in. */
async function pressOpen(id: string): Promise<void> {
  await fireEvent.press(node(id));
  await afterDelay(20);
}
async function leave(id: string): Promise<void> {
  await fireEvent(node(id), 'pointerLeave', mouse);
  await settle();
}
/** Past the fixture's 40ms open delay, and its 30ms close delay. */
async function afterDelay(ms = 80): Promise<void> {
  await wait(ms);
  await settle();
}
/** The props of the view the layer positions, around the app's bubble or popover. */
const placed = (id = 'bubble'): Record<string, unknown> => node(id).parent!.props;
async function escape(): Promise<void> {
  const key = shortcuts.find((one) => one.chord.key === 'Escape');
  assert.ok(key, 'Escape is a shortcut while an overlay is open');
  listeners.forEach((listener) =>
    listener({ type: 'shortcut', id: key.id, textInputFocused: false }),
  );
  await settle();
}
/** A touch starting on a node, which bubbles to the root as every touch does. */
/** A finger down on a node and up again, `dy` points further down: a tap, or a drag. */
async function touch(id: string, dy = 0): Promise<void> {
  const at = (pageY: number) => ({ pageX: 10, pageY, touches: [], changedTouches: [] });
  await fireEvent(node(id), 'touchStart', at(100));
  await fireEvent(node(id), 'touchEnd', at(100 + dy));
  await settle();
}
/** Whether `child` is `ancestor` or inside it. */
const within = (child: FakeFabricNode | null, ancestor: FakeFabricNode): boolean =>
  !!child && (child === ancestor || within(child.parent ?? null, ancestor));
/** The layers committed now. */
const layers = (): number =>
  app.fabric.committedOn(1).reduce((sum, top) => sum + countLayers(top), 0);
const countLayers = (at: FakeFabricNode): number =>
  (at.props['nativeID'] === 'overlays' ? 1 : 0) +
  at.children.reduce((sum, child) => sum + countLayers(child), 0);
const expanded = (id: string): unknown =>
  (node(id).props['accessibilityState'] as { expanded?: boolean } | undefined)?.expanded;
/** The accessibility focus events sent, by the `testID` of the node each went to. */
const screenReaderFocus = (): unknown[] =>
  app.fabric.commands
    .filter((command) => command.name === 'accessibilityEvent')
    .map((command) => command.node?.props['testID'] ?? command.viewName);

before(async () => {
  const mod = await compileFixture('fixtures/overlays.ts');
  app = await render(mod['OverlaysFixture'] as Type<Fixture>, {
    providers: [
      { provide: Menus.SOURCE, useValue: menus },
      { provide: AppState.SOURCE, useValue: appState },
    ],
  });
  app.fabric.frames.set('overlays', window);
  app.fabric.frames.set('scroller', window);
  app.fabric.frames.set('View', pane);
  app.fabric.frames.set('bubble', { x: 0, y: 0, width: 80, height: 24 });
  for (const [id, frame] of Object.entries(frames)) {
    app.fabric.frames.set(id, frame);
  }
  for (const id of ['h', 'r', 'm']) app.fabric.frames.set(id, frames.a);
});

beforeEach(async () => {
  await leave('a');
  await leave('b');
  await afterDelay(200); // past the close delay and the skip window
});

afterEach(async () => {
  app.fabric.frames.set('overlays', window);
  app.fabric.frames.set('View', pane);
  for (const [id, frame] of Object.entries(frames)) app.fabric.frames.set(id, frame);
  app.instance.disabled.set(false);
  app.instance.openDelay.set(undefined);
  app.instance.unhoverable.set(false);
  app.instance.side.set('top');
  app.instance.align.set('center');
  app.instance.sideOffset.set(0);
  app.instance.padding.set(0);
  app.instance.field.set(false);
  app.instance.controlled.set(false);
  app.instance.hidden.set(false);
  app.instance.aroundHidden.set(false);
  app.instance.present.set(true);
  app.instance.dialog.set(false);
  appStatus('active');
  await settle();
  if (shown('popover')) await touch('elsewhere');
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

  it('opens on hover only after the delay, with its text and data, and closes after leaving', async () => {
    await hover('a');
    assert.equal(shown(), null);
    await afterDelay();
    assert.equal(text('words'), 'Hide the sidebar');
    assert.equal(text('data'), 'mod+s');
    await leave('a');
    assert.equal(text('words'), 'Hide the sidebar', 'stays for the close delay');
    await afterDelay(60);
    assert.equal(shown(), null);
  });

  it('does not open when the pointer leaves before the delay', async () => {
    await hover('a');
    await leave('a');
    await afterDelay();
    assert.equal(shown(), null);
  });

  it("waits for the trigger's own delay over the service's", async () => {
    app.instance.openDelay.set(160);
    await settle();
    await hover('b');
    await afterDelay();
    assert.equal(shown(), null);
    await afterDelay(120);
    assert.equal(text('words'), 'Close');
  });

  it('places the bubble on the asked side, centred on the trigger, and is hidden from screen readers', async () => {
    await hover('a');
    await afterDelay();
    assert.equal(text('side'), 'bottom');
    assert.equal(text('align'), 'center');
    assert.equal(placed()['left'], 300 + 20 - 40);
    assert.equal(placed()['top'], 140);
    assert.equal(placed()['opacity'], 1);
    assert.equal(text('arrow'), '0');
    assert.equal(text('available'), '800');
    assert.equal(placed()['accessibilityElementsHidden'], true);
  });

  it('moves out by the side offset and along by the alignment', async () => {
    app.fabric.frames.set('b', { x: 300, y: 300, width: 40, height: 40 });
    app.instance.sideOffset.set(6);
    app.instance.align.set('start');
    await settle();
    await hover('b');
    await afterDelay();
    assert.equal(placed()['top'], 300 - 24 - 6);
    assert.equal(placed()['left'], 300);
    assert.equal(text('align'), 'start');
    app.instance.align.set('end');
    await settle();
    assert.equal(placed()['left'], 340 - 80);
  });

  it('flips to the other side when the asked one leaves the window', async () => {
    app.fabric.frames.set('a', { x: 300, y: 570, width: 40, height: 30 });
    await hover('a');
    await afterDelay();
    assert.equal(text('side'), 'top');
    assert.equal(placed()['top'], 570 - 24);
  });

  it('flips down from the top edge of the window', async () => {
    app.fabric.frames.set('b', { x: 300, y: 10, width: 40, height: 40 });
    await hover('b');
    await afterDelay();
    assert.equal(text('side'), 'bottom');
    assert.equal(placed()['top'], 50);
  });

  it('keeps the asked side when the bubble just fits against the edge', async () => {
    app.fabric.frames.set('b', { x: 300, y: 24, width: 40, height: 40 });
    await hover('b');
    await afterDelay();
    assert.equal(text('side'), 'top');
    assert.equal(placed()['top'], 0);
  });

  it('is drawn but not shown until it can be measured', async () => {
    app.fabric.frames.delete('View');
    await hover('a');
    await afterDelay();
    assert.equal(shown(), null);
    assert.equal(node('bubble').parent!.props['opacity'], 0);
  });

  it('stays inside the window along the other axis, by the collision padding', async () => {
    await hover('b');
    await afterDelay();
    assert.equal(text('side'), 'top');
    assert.equal(placed()['left'], 0);
    assert.equal(placed()['top'], 300 - 24);
    // Kept 20px right of centred, so the arrow moves 20px back to the trigger's middle.
    assert.equal(text('arrow'), '-20');
    app.instance.padding.set(8);
    await settle();
    assert.equal(placed()['left'], 8);
    assert.equal(text('arrow'), '-28');
    assert.equal(text('available'), '784');
  });

  it('keeps out of the safe area', async () => {
    const area = app.componentRef.injector.get(SafeArea);
    app.fabric.frames.set('b', { x: 300, y: 60, width: 40, height: 40 });
    await hover('b');
    await afterDelay();
    assert.equal(text('side'), 'top');
    area.report({ top: 47, right: 0, bottom: 34, left: 0 }, window);
    await settle();
    try {
      assert.equal(text('side'), 'bottom', 'placed again when the insets change');
      assert.equal(placed()['top'], 100);
    } finally {
      area.report({ top: 0, right: 0, bottom: 0, left: 0 }, window);
      await settle();
    }
  });

  it('is placed again when its size, the window or the trigger changes', async () => {
    app.fabric.frames.set('b', { x: 300, y: 300, width: 40, height: 40 });
    await hover('b');
    await afterDelay();
    assert.equal(placed()['left'], 280);
    app.instance.words.set('Close the window and every other');
    app.fabric.frames.set('View', { ...pane, width: 120 });
    await fireEvent(node('bubble').parent!, 'layout', { width: 120, height: 24 });
    assert.equal(placed()['left'], 260);
    app.fabric.frames.set('overlays', { ...window, width: 330 });
    await fireEvent(node('overlays'), 'layout', { width: 330, height: 600 });
    assert.equal(placed()['left'], 210, 'kept inside the narrower window');
    app.fabric.frames.set('b', { x: 100, y: 300, width: 40, height: 40 });
    await fireEvent(node('b'), 'layout', { x: 100, y: 300, width: 40, height: 40 });
    assert.equal(placed()['left'], 60);
    app.instance.words.set('Close');
  });

  it('opens at once on a hover soon after another closed, and with the delay again later', async () => {
    await hover('a');
    await afterDelay();
    await leave('a');
    await afterDelay(40);
    await hover('b');
    assert.equal(text('words'), 'Close');
    await leave('b');
    await afterDelay(200);
    await hover('a');
    assert.equal(shown(), null);
  });

  it('moves at once to a trigger entered while another is open, and stays when another leaves', async () => {
    await hover('a');
    await afterDelay();
    await hover('b');
    assert.equal(text('words'), 'Close');
    await leave('a');
    await afterDelay(60);
    assert.equal(text('words'), 'Close');
  });

  it('stays while the pointer is on the bubble, and closes when it leaves the bubble', async () => {
    await hover('b');
    await afterDelay();
    await leave('b');
    await fireEvent(node('bubble').parent!, 'pointerEnter', mouse);
    await afterDelay(60);
    assert.equal(text('words'), 'Close');
    await fireEvent(node('bubble').parent!, 'pointerLeave', mouse);
    await afterDelay(60);
    assert.equal(shown(), null);
  });

  it('closes at once on leave, and takes no pointer, with hoverable content off', async () => {
    app.instance.unhoverable.set(true);
    await settle();
    await hover('b');
    await afterDelay();
    assert.notEqual(placed()['pointerEvents'], 'auto');
    await leave('b');
    assert.equal(shown(), null);
  });

  it('closes on Escape', async () => {
    await hover('b');
    await afterDelay();
    await escape();
    assert.equal(shown(), null);
    assert.equal(
      shortcuts.some((one) => one.chord.key === 'Escape'),
      false,
      'Escape is left alone while nothing is open',
    );
  });

  it('opens none while disabled, and closes when disabled while open', async () => {
    app.instance.disabled.set(true);
    await settle();
    await hover('b');
    await afterDelay();
    assert.equal(shown(), null);
    await leave('b');
    app.instance.disabled.set(false);
    await settle();
    await afterDelay(200);
    await hover('b');
    await afterDelay();
    assert.equal(text('words'), 'Close');
    app.instance.disabled.set(true);
    await settle();
    assert.equal(shown(), null);
  });

  it('closes when a scroll view the trigger is in scrolls', async () => {
    await hover('a');
    await afterDelay();
    await fireEvent.scroll(node('scroller'), { contentOffset: { x: 0, y: 10 } });
    assert.equal(shown(), null);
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
    await touch('b');
    assert.equal(shown(), null);
    await afterDelay();
    assert.equal(shown(), null);
  });
});

describe('a tooltip closing', () => {
  it('closes when its trigger is hidden while open, and when a view around it is', async () => {
    await hover('h');
    await afterDelay();
    assert.equal(text('words'), 'Hidden soon');
    app.instance.hidden.set(true);
    await settle();
    assert.equal(shown(), null);
    app.instance.hidden.set(false);
    await settle();
    await leave('h');
    await afterDelay(200);
    await hover('h');
    await afterDelay();
    assert.equal(text('words'), 'Hidden soon');
    app.instance.aroundHidden.set(true);
    await settle();
    assert.equal(shown(), null);
    app.instance.aroundHidden.set(false);
    await settle();
    await leave('h');
  });

  it('closes when the screen its trigger is on goes, as a screen is pushed over it', async () => {
    await hover('h');
    await afterDelay();
    assert.equal(text('words'), 'Hidden soon');
    app.fabric.emit(node('around'), 'topWillDisappear', {});
    await settle();
    assert.equal(shown(), null);
    await leave('h');
  });

  it('closes when its trigger is removed while open, as a route change removes it', async () => {
    await hover('r');
    await afterDelay();
    assert.equal(text('words'), 'Removed soon');
    app.instance.present.set(false);
    await settle();
    await afterDelay();
    assert.equal(app.queryByTestId('bubble', all), null);
  });

  it('closes when the app leaves the foreground, even when it is back before anything runs', async () => {
    await hover('b');
    await afterDelay();
    assert.equal(text('words'), 'Close');
    // Away and back before anything else runs, as Android's paused timers have it.
    appStatus('background');
    appStatus('active');
    await settle();
    assert.equal(shown(), null);
    await leave('b');
    await afterDelay(200);
    await hover('b');
    await afterDelay();
    assert.equal(text('words'), 'Close');
    await leave('b');
  });

  it('is not left open by a fast enter, leave, enter and leave, or a quick run across triggers', async () => {
    await hover('a');
    await leave('a');
    await hover('a');
    await leave('a');
    await afterDelay(200);
    assert.equal(shown(), null);
    await hover('a');
    await afterDelay();
    await leave('a');
    await hover('b');
    await leave('b');
    await hover('a');
    await leave('a');
    await afterDelay(200);
    assert.equal(shown(), null);
    assert.equal(app.queryAllByTestId('bubble', all).length, 0);
  });
});

describe('the layer', () => {
  it('draws a tooltip in a dialog in a layer last in the dialog, over it, and lets it go with the dialog', async () => {
    app.instance.dialog.set(true);
    await settle();
    await hover('m');
    await afterDelay();
    assert.equal(text('words'), 'In the dialog');
    const dialog = app.getByTestId('dialog');
    const layer = node('bubble').parent!.parent!;
    assert.equal(layer.props['nativeID'], 'overlays');
    assert.equal(within(layer, dialog), true, 'the layer is in the dialog');
    assert.equal(dialog.children.at(-1), layer, 'and last in it, over what it holds');
    await leave('m');
    await afterDelay(200);
    app.instance.dialog.set(false);
    await settle();
    await hover('b');
    await afterDelay();
    assert.equal(layers(), 1, 'the root layer only: the dialog took its own away');
    await leave('b');
  });

  it('is one per page however many overlays open there', async () => {
    for (const id of ['a', 'b', 'a', 'b']) {
      await hover(id);
      await afterDelay();
      await leave(id);
    }
    await pressOpen('p');
    assert.equal(layers(), 1);
    await touch('elsewhere');
  });
});

describe('a popover drawn by the app', () => {
  it('opens on a press, below the trigger and centred, as a dialog, and says it is expanded', async () => {
    assert.equal(expanded('p'), false);
    await pressOpen('p');
    assert.ok(shown('popover'));
    assert.equal(text('popover-side'), 'bottom');
    assert.equal(placed('popover')['left'], 400 - 40);
    assert.equal(placed('popover')['top'], 220);
    assert.equal(placed('popover')['role'], 'dialog');
    assert.equal(placed('popover')['pointerEvents'], 'auto');
    assert.equal(expanded('p'), true);
  });

  it('moves the screen reader to the first focusable view inside, and back to the trigger', async () => {
    app.fabric.commands.length = 0;
    await pressOpen('p');
    assert.deepEqual(screenReaderFocus(), ['done']);
    await fireEvent.press(node('done'));
    assert.equal(shown('popover'), null, "the template's close closes it");
    assert.deepEqual(screenReaderFocus(), ['done', 'p']);
    assert.equal(expanded('p'), false);
  });

  it('gives a text field inside the keyboard, and takes it back on close', async () => {
    app.instance.field.set(true);
    await settle();
    app.fabric.commands.length = 0;
    await pressOpen('p');
    const field = app.fabric.commands.filter((one) => one.name === 'focus');
    assert.equal(field.length, 1);
    assert.equal(field[0]!.node?.props['testID'], 'field');
    // Native says the field took the keyboard, as it does once told to.
    await fireEvent(node('field'), 'focus');
    await fireEvent.press(node('p'));
    assert.equal(shown('popover'), null, 'a second press closes it');
    assert.ok(
      app.fabric.commands.some((one) => one.name === 'blur' && one.viewName === 'TextInput'),
      'the field gives the keyboard back',
    );
  });

  it('stays open for a press inside it, and closes on a press outside it and the trigger', async () => {
    await fireEvent.press(node('p'));
    await touch('popover');
    assert.ok(shown('popover'));
    await touch('elsewhere');
    assert.equal(shown('popover'), null);
  });

  it('stays open while a finger drags outside it, or a scroll view takes the touch, as a scroll', async () => {
    await fireEvent.press(node('p'));
    await touch('elsewhere', 40);
    assert.ok(shown('popover'), 'a drag is a scroll, not a press');
    await fireEvent(node('elsewhere'), 'touchStart', { pageX: 10, pageY: 100, touches: [] });
    await fireEvent(node('elsewhere'), 'touchCancel', { pageX: 10, pageY: 100, touches: [] });
    await settle();
    assert.ok(shown('popover'), 'a touch a scroll view took over is not a press');
    await touch('elsewhere', 4);
    assert.equal(shown('popover'), null, 'a few points of wobble is still a press');
  });

  it('closes on Escape, the last overlay opened first', async () => {
    await fireEvent.press(node('p'));
    await hover('b');
    await afterDelay();
    await escape();
    assert.equal(shown(), null);
    assert.ok(shown('popover'));
    await escape();
    assert.equal(shown('popover'), null);
  });

  it('leaves the open state to the app when it binds it', async () => {
    await fireEvent.press(node('c'));
    assert.deepEqual(app.instance.asked, [true]);
    assert.equal(shown('popover'), null, 'the app kept it closed');
    app.instance.controlled.set(true);
    await settle();
    assert.ok(shown('popover'));
    assert.equal(placed('popover')['top'], 420);
    await escape();
    assert.deepEqual(app.instance.asked, [true, false]);
    assert.ok(shown('popover'), 'the app kept it open');
    app.instance.controlled.set(false);
    await settle();
    assert.equal(shown('popover'), null);
    app.instance.asked.length = 0;
  });

  it('follows its trigger as a scroll view scrolls, and hides while the trigger is scrolled out', async () => {
    await fireEvent.press(node('s'));
    assert.equal(placed('popover')['top'], 120);
    app.fabric.frames.set('s', { x: 100, y: 60, width: 40, height: 20 });
    await fireEvent.scroll(node('scroller'), { contentOffset: { x: 0, y: 40 } });
    assert.equal(placed('popover')['top'], 80);
    assert.equal(placed('popover')['opacity'], 1);
    app.fabric.frames.set('s', { x: 100, y: -30, width: 40, height: 20 });
    await fireEvent.scroll(node('scroller'), { contentOffset: { x: 0, y: 130 } });
    assert.equal(node('popover').parent!.props['opacity'], 0);
    app.fabric.frames.set('s', frames.s);
    await fireEvent.scroll(node('scroller'), { contentOffset: { x: 0, y: 0 } });
    assert.equal(placed('popover')['opacity'], 1);
  });
});
