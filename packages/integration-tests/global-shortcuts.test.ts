/**
 * The `GlobalShortcuts` service, on a fake host.
 *
 * The host contract, `NgNativeGlobalShortcuts`: `register(id, chord)` with the chord as
 * `parseShortcut` reads it for macOS, answering whether the OS gave it; `unregister(id)`. Events on
 * `ngNativeGlobalShortcuts`: `{ type: 'press', id }`.
 */
import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';
import { GlobalShortcuts, type NativeGlobalShortcuts } from '@ng-native/device';
import { cleanup, injectService } from '@ng-native/testing';

afterEach(cleanup);

function fakeHost(refused: readonly string[] = []) {
  const log: string[] = [];
  let listener: ((event: { type: 'press'; id: number }) => void) | null = null;
  const native: NativeGlobalShortcuts = {
    register: (id, chord) => {
      log.push(`register ${id} ${JSON.stringify(chord)}`);
      return !refused.includes(chord.key);
    },
    unregister: (id) => void log.push(`unregister ${id}`),
    subscribe: (next) => {
      listener = next;
      return () => (listener = null);
    },
  };
  return { native, log, press: (id: number) => listener?.({ type: 'press', id }) };
}

it('runs a shortcut each time the host says it was pressed, and gives it back', () => {
  const host = fakeHost();
  const shortcuts = injectService(GlobalShortcuts, {
    providers: [{ provide: GlobalShortcuts.SOURCE, useValue: host.native }],
  });
  assert.equal(shortcuts.available(), true);
  let next = 0;
  const release = shortcuts.register('mod+alt+ArrowRight', () => next++);
  assert.ok(release);
  // mod is Cmd: the chord is read for a Mac whatever OS the test runs as.
  assert.deepEqual(host.log, [
    'register 1 {"key":"ArrowRight","meta":true,"ctrl":false,"alt":true,"shift":false}',
  ]);
  host.press(1);
  host.press(1);
  assert.equal(next, 2);

  release();
  release();
  host.press(1);
  assert.equal(next, 2);
  assert.deepEqual(host.log.slice(1), ['unregister 1']);
});

it('answers null for a chord the OS refuses, and on a host with none', () => {
  const host = fakeHost(['F1']);
  const shortcuts = injectService(GlobalShortcuts, {
    providers: [{ provide: GlobalShortcuts.SOURCE, useValue: host.native }],
  });
  assert.equal(
    shortcuts.register('F1', () => {}),
    null,
  );
  assert.throws(() => shortcuts.register('mod+', () => {}));

  const none = injectService(GlobalShortcuts, {
    providers: [{ provide: GlobalShortcuts.SOURCE, useValue: null }],
  });
  assert.equal(none.available(), false);
  assert.equal(
    none.register('mod+k', () => {}),
    null,
  );
});

it('gives back every shortcut it holds when it goes', () => {
  const host = fakeHost();
  const shortcuts = injectService(GlobalShortcuts, {
    providers: [{ provide: GlobalShortcuts.SOURCE, useValue: host.native }],
  });
  shortcuts.register('mod+b', () => {});
  shortcuts.register('mod+n', () => {});
  const ids = host.log.map((line) => line.split(' ')[1]);
  shortcuts.ngOnDestroy();
  assert.deepEqual(
    host.log.slice(2),
    ids.map((id) => `unregister ${id}`),
  );
});

it("gives two instances different ids, so one never takes back the other's shortcut", () => {
  const host = fakeHost();
  const make = () =>
    injectService(GlobalShortcuts, {
      providers: [{ provide: GlobalShortcuts.SOURCE, useValue: host.native }],
    });
  make().register('mod+b', () => {});
  make().register('mod+n', () => {});
  const ids = host.log.map((line) => line.split(' ')[1]);
  assert.notEqual(ids[0], ids[1]);
});
