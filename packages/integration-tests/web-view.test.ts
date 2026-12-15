/**
 * `WebView` from `@ng-native/expo`: a `<web-view>` with no `(shouldStartLoadWithRequest)` binding
 * lets each held navigation go ahead, as React's WebView does, and one with a binding leaves the
 * answer to the app.
 */
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, it } from 'node:test';
import type { Type } from '@angular/core';
import { cleanup, fireEvent, render, screen } from '@ng-native/testing';
import { compileFixture } from './compile.ts';

const host = globalThis as { nativeModuleProxy?: Record<string, unknown> };
let answers: [boolean, number][] = [];
let saved: Record<string, unknown> | undefined;
let mod: Record<string, unknown>;

before(async () => {
  mod = await compileFixture('fixtures/web-view.ts');
});
beforeEach(() => {
  answers = [];
  saved = host.nativeModuleProxy;
  host.nativeModuleProxy = {
    RNCWebViewModule: {
      shouldStartLoadWithLockIdentifier: (start: boolean, lock: number) =>
        answers.push([start, lock]),
    },
  };
});
afterEach(() => {
  host.nativeModuleProxy = saved;
  cleanup();
});
after(() => cleanup());

it('lets a bare web view load its page, committed as RNCWebView with no registerNativeViews call', async () => {
  await render(mod['BareWebView'] as Type<unknown>);
  const page = screen.getByTestId('page');
  assert.equal(page.viewName, 'RNCWebView');
  await fireEvent(page, 'shouldStartLoadWithRequest', {
    url: 'https://example.com/',
    lockIdentifier: 7,
  });
  assert.deepEqual(answers, [[true, 7]]);
});

it('leaves the answer to a template that binds shouldStartLoadWithRequest', async () => {
  const { fixture } = await render(mod['AskingWebView'] as Type<unknown>);
  await fireEvent(screen.getByTestId('page'), 'shouldStartLoadWithRequest', {
    url: 'https://example.com/',
    lockIdentifier: 3,
  });
  assert.deepEqual((fixture.componentInstance as { asked(): string[] }).asked(), [
    'https://example.com/',
  ]);
  assert.deepEqual(answers, [[false, 3]]);
});
