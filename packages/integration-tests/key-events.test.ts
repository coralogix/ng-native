/**
 * `(keydown)` and `(keyup)` on a focused view, which the macOS and Linux desktop hosts send as
 * `topKeyDown` and `topKeyUp` once a binding commits `onKeyDown` or `onKeyUp`, and `[handledKeys]`,
 * the key presses whose default the host skips (issue 2169). JavaScript runs off the UI thread, so
 * a handler's verdict would come too late to stop the key; the host reads the prop instead.
 */
import assert from 'node:assert/strict';
import { afterEach, before, it } from 'node:test';
import type { Type } from '@angular/core';
import { cleanup, fireEvent, render, screen, settle } from '@ng-native/testing';
import { compileFixture } from './compile.ts';

afterEach(cleanup);

let Component: Type<{ heard(): [string, unknown][]; targets: string[] }>;
before(async () => {
  const mod = await compileFixture('fixtures/key-events.ts');
  Component = mod['KeyEvents'] as typeof Component;
});

const ENTER = {
  key: 'Enter',
  code: 'Enter',
  shiftKey: true,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  repeat: false,
};

it('opts a view into the key events its bindings listen for, and no other view', async () => {
  await render(Component, { os: 'macos' });
  const item = screen.getByTestId('item').props;
  assert.equal(item['onKeyDown'], true);
  assert.equal(item['onKeyUp'], true);
  assert.equal(screen.getByTestId('menu').props['onKeyUp'], undefined);
  assert.equal(screen.getByTestId('plain').props['onKeyDown'], undefined);
});

it('runs the focused view keydown with the key and modifiers, then its ancestor', async () => {
  const { componentRef } = await render(Component, { os: 'macos' });
  await fireEvent(screen.getByTestId('item'), 'keyDown', ENTER);
  await fireEvent(screen.getByTestId('item'), 'keyUp', ENTER);
  await settle();
  // Each read twice: off the event, as on the web, and off `nativeEvent`, as React Native has it.
  assert.deepEqual(componentRef.instance.heard(), [
    ['item', ENTER],
    ['item', ENTER],
    ['menu', ENTER],
    ['menu', ENTER],
    ['up', ENTER],
    ['up', ENTER],
  ]);
  assert.deepEqual(componentRef.instance.targets, ['object', 'object', 'object']);
});

it('commits handled keys as chords for the OS, mod as Cmd on macOS', async () => {
  await render(Component, { os: 'macos' });
  const chord = { meta: false, ctrl: false, alt: false, shift: false };
  assert.deepEqual(screen.getByTestId('menu').props['handledKeys'], [
    { ...chord, key: 'ArrowUp' },
    { ...chord, key: 'ArrowDown' },
  ]);
  assert.deepEqual(screen.getByTestId('composer').props['handledKeys'], [
    { ...chord, key: 'Enter', meta: true },
  ]);
});

it('reads mod as Ctrl on Linux', async () => {
  await render(Component, { os: 'linux' });
  assert.deepEqual(screen.getByTestId('composer').props['handledKeys'], [
    { key: 'Enter', meta: false, ctrl: true, alt: false, shift: false },
  ]);
});

it('commits no handled keys on a phone, which reads none', async () => {
  await render(Component, { os: 'ios', osVersion: 26 });
  assert.equal(screen.getByTestId('menu').props['handledKeys'], undefined);
});
