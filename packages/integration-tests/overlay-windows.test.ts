/**
 * Overlays in an app with several windows: `Overlays` draws each in a layer of the window its
 * trigger is in, put last in that window's root as the first opens there and kept for the
 * window's life. A tooltip with no `overlayTooltip` template in its window is a plain pill.
 */
import assert from 'node:assert/strict';
import { afterEach, before, describe, it } from 'node:test';
import type { Type } from '@angular/core';
import { AppWindows, type NativeWindowEvent, type NativeWindows } from '@ng-native/device';
import { mount, type MountResult } from '@ng-native/platform';
import { createFakeFabric, settle, type FakeFabric, type FakeFabricNode } from '@ng-native/testing';
import { compileFixture } from './compile.ts';

let fixtures: Record<string, Type<unknown>>;
before(async () => {
  fixtures = (await compileFixture('fixtures/overlay-windows.ts')) as Record<string, Type<unknown>>;
});

/** What the fake host last subscribed with: send it a window event. */
let sendWindowEvent: (event: NativeWindowEvent) => void = () => {};

/** A host that opens a surface a call: 11, 21, ... */
function fakeHost(): NativeWindows {
  let next = 11;
  return {
    open: async () => {
      const surface = next;
      next += 10;
      return surface;
    },
    close: () => {},
    focus: () => {},
    setTitle: () => {},
    quit: () => {},
    answerQuit: () => {},
    subscribe: (listener) => {
      sendWindowEvent = listener;
      return () => {};
    },
  };
}

let apps: MountResult[] = [];
afterEach(() => {
  for (const app of apps) app.applicationRef.destroy();
  apps = [];
});

function find(nodes: readonly FakeFabricNode[], id: string): FakeFabricNode | undefined {
  for (const node of nodes) {
    if (node.props['testID'] === id) return node;
    const hit = find(node.children, id);
    if (hit) return hit;
  }
  return undefined;
}

const words = (node: FakeFabricNode): string =>
  node.viewName === 'RawText'
    ? String(node.props['text'] ?? '')
    : node.children.map(words).join('');

async function press(fabric: FakeFabric, node: FakeFabricNode | undefined): Promise<void> {
  assert.ok(node, 'the view to press is committed');
  fabric.emit(node, 'topTouchStart', { touches: [{}], changedTouches: [{}] });
  fabric.emit(node, 'topTouchEnd', { touches: [], changedTouches: [{}] });
  await settle();
}

/** The layer, as the last view of the window's root, or undefined. */
const layerOn = (fabric: FakeFabric, surface: number): FakeFabricNode | undefined => {
  const last = fabric.committedOn(surface).at(-1);
  return last?.props['nativeID'] === 'overlays' ? last : undefined;
};

describe('overlays in several windows', () => {
  it("draws each window's overlays in that window, last in its root, from the first one", async () => {
    const fabric = createFakeFabric();
    const app = mount(1, fixtures['OverlayWindow']!, fabric, {
      providers: [{ provide: AppWindows.SOURCE, useValue: fakeHost() }],
    });
    apps.push(app);
    await settle();
    const windows = app.applicationRef.injector.get(AppWindows);
    await windows.open(fixtures['OverlayWindow']!, { inputs: { name: 'second' } });
    await settle();
    assert.equal(layerOn(fabric, 11), undefined, 'no layer before an overlay opens');
    assert.equal(layerOn(fabric, 21), undefined);

    await press(fabric, find(fabric.committedOn(21), 'open'));
    const second = layerOn(fabric, 21);
    assert.ok(second, "the second window's layer is last in its root");
    assert.equal(words(find([second], 'card-name')!), 'second');
    assert.equal(layerOn(fabric, 11), undefined, 'and the main window has none');
    assert.equal(find(fabric.committedOn(11), 'card'), undefined);

    await press(fabric, find(fabric.committedOn(11), 'open'));
    const main = layerOn(fabric, 11);
    assert.ok(main, "the main window's layer is last in its root");
    assert.equal(words(find([main], 'card-name')!), 'main');
    assert.equal(
      find(fabric.committedOn(21), 'card-name') &&
        words(find(fabric.committedOn(21), 'card-name')!),
      'second',
    );

    // Each closes in its own window. The layer stays, empty, for the next one.
    await press(fabric, find(fabric.committedOn(21), 'open'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    await settle();
    assert.equal(find(fabric.committedOn(21), 'card'), undefined, "the second window's is gone");
    assert.ok(find(fabric.committedOn(11), 'card'), "and the main window's is still open");
    const kept = layerOn(fabric, 21);
    assert.ok(kept, 'the layer stays');
    assert.equal(kept.children.length, 0, 'with nothing in it');
    await press(fabric, find(fabric.committedOn(21), 'open'));
    assert.equal(words(find(fabric.committedOn(21), 'card-name')!), 'second', 'and opens again');
  });

  it('lets an overlay go once its window closes while it is open', async () => {
    const fabric = createFakeFabric();
    const app = mount(1, fixtures['OverlayWindow']!, fabric, {
      providers: [{ provide: AppWindows.SOURCE, useValue: fakeHost() }],
    });
    apps.push(app);
    await settle();
    const windows = app.applicationRef.injector.get(AppWindows);
    const second = await windows.open(fixtures['OverlayWindow']!, { inputs: { name: 'second' } });
    await settle();
    await press(fabric, find(fabric.committedOn(21), 'open'));
    assert.ok(layerOn(fabric, 21));
    const errors: unknown[] = [];
    const heard = (error: unknown) => void errors.push(error);
    process.on('uncaughtException', heard);
    try {
      assert.equal(await second!.close(), true);
      await new Promise((resolve) => setTimeout(resolve, 50));
      await settle();
    } finally {
      process.off('uncaughtException', heard);
    }
    assert.deepEqual(errors, [], 'released without reading the closed window');
    await press(fabric, find(fabric.committedOn(11), 'open'));
    assert.ok(layerOn(fabric, 11), 'and the main window still opens its own');
  });

  it('closes a tooltip when its window stops being the key window', async () => {
    const fabric = createFakeFabric();
    const app = mount(1, fixtures['OverlayWindow']!, fabric, {
      providers: [{ provide: AppWindows.SOURCE, useValue: fakeHost() }],
    });
    apps.push(app);
    await settle();
    const windows = app.applicationRef.injector.get(AppWindows);
    await windows.open(fixtures['OverlayWindow']!, { inputs: { name: 'second' } });
    await settle();
    sendWindowEvent({ type: 'focus', surface: 21 });
    await settle();
    fabric.emit(find(fabric.committedOn(21), 'tip')!, 'topPointerEnter', { pointerType: 'mouse' });
    await new Promise((resolve) => setTimeout(resolve, 600));
    await settle();
    assert.equal(words(layerOn(fabric, 21)!).trim(), 'Default look');
    sendWindowEvent({ type: 'focus', surface: 11 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await settle();
    assert.equal(layerOn(fabric, 21)!.children.length, 0, 'closed as the other window took focus');
  });

  it('draws a tooltip as a plain pill where the window has no tooltip template', async () => {
    const fabric = createFakeFabric();
    const app = mount(1, fixtures['OverlayWindow']!, fabric);
    apps.push(app);
    await settle();
    const root = app.applicationRef.components[0]!.instance as { tip(): { show(): void } };
    root.tip().show();
    await settle();
    const layer = fabric.committedOn(1).at(-1)!;
    assert.equal(layer.props['nativeID'], 'overlays');
    assert.equal(words(layer).trim(), 'Default look');
  });
});
