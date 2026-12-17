/**
 * A docked bar on a screen something covers. The keyboard it sits on belongs to the window, so it
 * would stay up over a screen pushed over the bar's own or a sheet presented from it; the dock
 * lets it go when its screen goes behind.
 *
 * And a docked bar, or a view keeping clear of the keyboard, in a sheet on iOS: React Native
 * measures a view there from the sheet's own top, while the keyboard's `screenY` counts from the
 * top of the screen.
 */
import assert from 'node:assert/strict';
import { afterEach, before, describe, it } from 'node:test';
import type { Type } from '@angular/core';
import type { Routes } from '@angular/router';
import { Keyboard, type KeyboardMetrics } from '@ng-native/device';
import { cleanup, fireEvent, render, screen, settle } from '@ng-native/testing';
import { NativeNavigation } from '../router/src/native-navigation.ts';
import { provideNativeRouter } from '../router/src/provide-native-router.ts';
import { compileFixture } from './compile.ts';

afterEach(cleanup);

let mod: Record<string, unknown>;
before(async () => {
  mod = await compileFixture('fixtures/docked-stack.ts');
});

/** An iPhone 17's window. */
const WINDOW = { width: 402, height: 874, colorScheme: 'light' as const };

async function boot(conditions?: typeof WINDOW) {
  let dismissals = 0;
  const listeners = new Set<(metrics: KeyboardMetrics) => void>();
  const app = await render(mod['DockedShell'] as Type<unknown>, {
    conditions,
    providers: [
      provideNativeRouter(mod['dockedRoutes'] as Routes),
      {
        provide: Keyboard.SOURCE,
        useValue: {
          subscribe: (listener: (metrics: KeyboardMetrics) => void) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
          dismiss: () => {
            dismissals++;
            for (const listener of listeners) listener({ height: 0 });
          },
        },
      },
    ],
  });
  await settle();
  const navigation = app.componentRef.injector.get(NativeNavigation);
  const keyboard = async (metrics: KeyboardMetrics) => {
    for (const listener of listeners) listener(metrics);
    await settle();
  };
  return { ...app, navigation, keyboard, dismissals: () => dismissals };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('a docked bar on a covered screen', () => {
  it('steps down when a screen is pushed over its own', async () => {
    const { navigation, keyboard, dismissals } = await boot();
    await keyboard({ height: 52, screenY: 822 });
    await navigation.push('/profile');
    await settle();
    assert.equal(dismissals(), 1, 'the bar gives up the keyboard');
    await wait(400);
    // And stays down: it does not claim the keyboard back over the screen in front.
    assert.equal(dismissals(), 1);
  });

  it('steps down when a sheet is presented from its screen', async () => {
    const { navigation, keyboard, dismissals } = await boot();
    await keyboard({ height: 52, screenY: 822 });
    await navigation.present('/profile', { as: 'formSheet' });
    await settle();
    assert.equal(dismissals(), 1);
  });
});

describe('keeping clear of the keyboard in a sheet on iOS', () => {
  /** Presented as a form sheet that starts 62 points down the screen, measuring as starting at 0. */
  async function inSheet(path: string) {
    const app = await boot(WINDOW);
    await app.navigation.present(path, { as: 'formSheet' });
    await settle();
    app.fabric.frames.set('RNSScreen', { x: 0, y: 0, width: 402, height: 812 });
    return app;
  }

  it("pads a docked bar by the keyboard's whole overlap, not less the sheet's top", async () => {
    const { fabric, keyboard } = await inSheet('/sheet-thread');
    // The bar ends at the sheet's bottom: 812 in the sheet, 874 on the screen.
    fabric.frames.set('sheet-dock', { x: 0, y: 724, width: 402, height: 88 });
    await fireEvent(screen.getByTestId('sheet-dock'), 'layout', {
      x: 0,
      y: 724,
      width: 402,
      height: 88,
    });
    await keyboard({ height: 336, screenY: 538 });
    assert.equal(screen.getByTestId('sheet-dock').props['paddingBottom'], 874 - 538);
  });

  it("pads a keyboard-avoiding view by the keyboard's whole overlap, not less the sheet's top", async () => {
    const { fabric, keyboard } = await inSheet('/sheet-form');
    fabric.frames.set('sheet-avoider', { x: 0, y: 0, width: 402, height: 812 });
    await fireEvent(screen.getByTestId('sheet-avoider'), 'layout', {
      x: 0,
      y: 0,
      width: 402,
      height: 812,
    });
    await keyboard({ height: 336, screenY: 538 });
    assert.equal(screen.getByTestId('sheet-avoider').props['paddingBottom'], 874 - 538);
  });
});
