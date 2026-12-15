/**
 * The background of a screen presented as a sheet on iOS.
 *
 * From iOS 26 UIKit draws a sheet's surface itself, behind the screen. Before 26 it draws none, so
 * a sheet whose page paints no background of its own shows the screen under it through its
 * content. react-native-screens sets no background either, so the outlet gives such a screen the
 * system's background there, as the weakest style it has: any the page gives itself wins.
 */
import assert from 'node:assert/strict';
import { afterEach, before, describe, it } from 'node:test';
import type { Type } from '@angular/core';
import type { Routes } from '@angular/router';
import { registerPlatformComponents } from '@ng-native/fabric';
import { cleanup, render, settle, type FakeFabricNode, type TestOs } from '@ng-native/testing';
import { NativeNavigation } from '../router/src/native-navigation.ts';
import type { StackPresentation } from '../router/src/screen-presentation.ts';
import { provideNativeRouter } from '../router/src/provide-native-router.ts';
import { registerScreenComponents } from '../router/src/screens.ts';
import { compileFixture } from './compile.ts';

const SYSTEM_BACKGROUND = { semantic: ['systemBackground'] };

const flatten = (nodes: FakeFabricNode[]): FakeFabricNode[] =>
  nodes.flatMap((node) => [node, ...flatten(node.children)]);

let mod: Record<string, unknown>;
before(async () => {
  mod = await compileFixture('fixtures/sheet-background.ts');
});
afterEach(() => {
  cleanup();
  registerPlatformComponents('ios');
  registerScreenComponents();
});

/** The screens committed once `how` has run, on `os` at `version`. */
async function open(
  os: TestOs,
  version: number,
  how: (navigation: NativeNavigation) => Promise<unknown>,
): Promise<FakeFabricNode[]> {
  registerScreenComponents();
  const app = await render(mod['SheetBackgroundShell'] as Type<unknown>, {
    os,
    osVersion: version,
    providers: [provideNativeRouter(mod['routes'] as Routes)],
  });
  await settle();
  await how(app.componentRef.injector.get(NativeNavigation));
  await settle();
  return flatten(app.fabric.committed).filter((node) => node.viewName === 'RNSScreen');
}

const presented = (screens: FakeFabricNode[], as: StackPresentation) =>
  screens.filter((node) => node.props['stackPresentation'] === as);

describe('a screen presented as a sheet on iOS before 26', () => {
  for (const as of ['formSheet', 'pageSheet', 'modal'] as const) {
    it(`gives a ${as} the system background when its page paints none`, async () => {
      const screens = await open('ios', 18, (navigation) => navigation.present('/bare', { as }));
      const [sheet] = presented(screens, as);
      assert.ok(sheet, `no ${as} screen was committed`);
      assert.deepEqual(sheet.props['backgroundColor'], SYSTEM_BACKGROUND);
    });
  }

  it('gives a sheet presented in the stack, not over it, the same', async () => {
    const screens = await open('ios', 18, (navigation) =>
      navigation.push('/bare', { presentation: { stackPresentation: 'formSheet' } }),
    );
    const [sheet] = presented(screens, 'formSheet');
    assert.ok(sheet, 'no formSheet screen was committed');
    assert.deepEqual(sheet.props['backgroundColor'], SYSTEM_BACKGROUND);
  });

  it("keeps the page's own background, from its stylesheet or bound", async () => {
    for (const page of ['/painted', '/bound']) {
      const pushed = await open('ios', 18, (navigation) => navigation.push(page));
      const own = pushed.at(-1)!.props['backgroundColor'];
      assert.ok(own !== undefined, `${page} paints nothing of its own`);
      cleanup();
      const [sheet] = presented(
        await open('ios', 18, (navigation) => navigation.present(page, { as: 'formSheet' })),
        'formSheet',
      );
      assert.deepEqual(sheet!.props['backgroundColor'], own, page);
      cleanup();
    }
  });

  it('leaves a pushed screen, and a stack inside the sheet, to the sheet behind them', async () => {
    const screens = await open('ios', 18, async (navigation) => {
      await navigation.push('/bare');
      await navigation.present('/stack', { as: 'formSheet' });
      await navigation.push('/stack/next');
    });
    const plain = screens.filter((node) => (node.props['stackPresentation'] ?? 'push') === 'push');
    assert.ok(plain.length >= 3, `expected the pushed screens, got ${plain.length}`);
    for (const node of plain) assert.equal(node.props['backgroundColor'], undefined);
  });
});

describe('a screen presented as a sheet where the system draws its surface', () => {
  it('paints nothing on iOS 26, whose sheet has a surface of its own', async () => {
    const [sheet] = presented(
      await open('ios', 26, (navigation) => navigation.present('/bare', { as: 'formSheet' })),
      'formSheet',
    );
    assert.equal(sheet!.props['backgroundColor'], undefined);
  });

  it('paints nothing on Android', async () => {
    const [sheet] = presented(
      await open('android', 15, (navigation) => navigation.present('/bare', { as: 'formSheet' })),
      'formSheet',
    );
    assert.equal(sheet!.props['backgroundColor'], undefined);
  });
});
