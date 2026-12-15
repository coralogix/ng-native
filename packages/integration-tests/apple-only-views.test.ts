/**
 * The known views a library has on iOS (and the desktop host) and none of on Android: Liquid Glass,
 * SF Symbols, the Sign in with Apple button, the contact access button, live photos, the segmented control and the date picker. On Android
 * React Native ends the app on the main thread for a view it has no manager for, so each commits
 * as a plain view there, as each library's own component does without a native view (#2125).
 */
import assert from 'node:assert/strict';
import { afterEach, before, describe, it } from 'node:test';
import type { Type } from '@angular/core';
import { registerExpoViews } from '@ng-native/expo';
import { cleanup, render, screen, settle, type TestOs } from '@ng-native/testing';
import { compileFixture } from './compile.ts';

let expoViews: Type<unknown>;
let controls: Type<unknown>;
let livePhoto: Type<unknown>;
before(async () => {
  livePhoto = (await compileFixture('fixtures/apple-only-views.ts'))[
    'AppleOnlyViews'
  ] as Type<unknown>;
  expoViews = (await compileFixture('fixtures/expo-views.ts'))['ExpoViewsFixture'] as Type<unknown>;
  controls = (await compileFixture('fixtures/community-controls.ts'))[
    'CommunityControls'
  ] as Type<unknown>;
});
afterEach(cleanup);

/** Each element's view, by its nativeID, as `os` commits them. */
async function views(os: TestOs): Promise<Record<string, string>> {
  registerExpoViews(
    'expo-glass',
    'expo-glass-container',
    'expo-symbol',
    'apple-sign-in-button',
    'contact-access-button',
    'expo-live-photo',
  );
  await render(expoViews, { os });
  await settle();
  const seen: Record<string, string> = {};
  for (const id of ['container', 'glass', 'heart', 'apple', 'contacts']) {
    seen[id] = screen.getByTestId(id).viewName;
  }
  cleanup();
  await render(controls, { os });
  await settle();
  for (const id of ['segments', 'date']) seen[id] = screen.getByTestId(id).viewName;
  cleanup();
  await render(livePhoto, { os });
  await settle();
  seen['live'] = screen.getByTestId('live').viewName;
  return seen;
}

/** The props a plain `<view>` commits beside them on `os`. */
async function plainViewProps(os: TestOs): Promise<Record<string, unknown>> {
  await views(os);
  return screen.getByTestId('view').props;
}

describe('a view its library has only on Apple platforms', () => {
  it('is a plain view on Android', async () => {
    assert.deepEqual(await views('android'), {
      container: 'View',
      glass: 'View',
      heart: 'View',
      apple: 'View',
      contacts: 'View',
      segments: 'View',
      date: 'View',
      live: 'View',
    });
  });

  it("keeps the library view's default props off every plain view on Android", async () => {
    const props = await plainViewProps('android');
    assert.equal(props['onChange'], undefined, "segmented-control's onChange");
    assert.equal(props['type'], undefined, "expo-symbol's type");
  });

  it("is the library's view on iOS and macOS", async () => {
    const native = {
      container: 'ViewManagerAdapter_ExpoGlassEffect_GlassContainer',
      glass: 'ViewManagerAdapter_ExpoGlassEffect_GlassView',
      heart: 'ViewManagerAdapter_SymbolModule',
      apple: 'ViewManagerAdapter_ExpoAppleAuthentication',
      contacts: 'ViewManagerAdapter_ExpoContactAccessButton',
      segments: 'RNCSegmentedControl',
      date: 'RNDateTimePicker',
      live: 'ViewManagerAdapter_ExpoLivePhoto_LivePhotoView',
    };
    assert.deepEqual(await views('ios'), native);
    assert.deepEqual(await views('macos'), native);
  });
});
