/**
 * `WebView` from `@ng-native/expo`: a `<web-view>` with no `(shouldStartLoadWithRequest)` binding
 * lets each held navigation to an origin `originWhitelist` lists go ahead and opens others outside,
 * as React's WebView does, and one with a binding leaves the answer to the app, on Android too.
 */
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, it } from 'node:test';
import type { Type } from '@angular/core';
import { DeepLinks } from '@ng-native/device';
import { cleanup, fireEvent, render, screen } from '@ng-native/testing';
import { compileFixture } from './compile.ts';

const host = globalThis as {
  nativeModuleProxy?: Record<string, unknown>;
  RN$registerCallableModule?: (name: string, factory: () => object) => void;
};
type Sent = { messagingModuleName?: string; nativeEvent?: object };
type Messaging = { onShouldStartLoadWithRequest(sent: Sent): void };
let opened: string[] = [];
const links = {
  provide: DeepLinks.SOURCE,
  useValue: {
    launchUrl: async () => null,
    subscribe: () => () => {},
    open: (url: string) => opened.push(url),
    openSettings: () => {},
  },
};
let answers: [boolean, number][] = [];
let saved: Record<string, unknown> | undefined;
let mod: Record<string, unknown>;

before(async () => {
  mod = await compileFixture('fixtures/web-view.ts');
});
beforeEach(() => {
  answers = [];
  opened = [];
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

it('opens a link to another scheme outside, as React does, and refuses it in the view', async () => {
  await render(mod['BareWebView'] as Type<unknown>, { providers: [links] });
  await fireEvent(screen.getByTestId('page'), 'shouldStartLoadWithRequest', {
    url: 'mailto:someone@example.com',
    lockIdentifier: 4,
  });
  assert.deepEqual(answers, [[false, 4]]);
  assert.deepEqual(opened, ['mailto:someone@example.com']);
});

it('lets only the origins originWhitelist lists load in the view', async () => {
  await render(mod['ListedWebView'] as Type<unknown>, { providers: [links] });
  const page = screen.getByTestId('page');
  assert.deepEqual(page.props['originWhitelist'], ['https://example.com']);
  await fireEvent(page, 'shouldStartLoadWithRequest', {
    url: 'https://example.com/a',
    lockIdentifier: 1,
  });
  await fireEvent(page, 'shouldStartLoadWithRequest', {
    url: 'https://other.com/',
    lockIdentifier: 2,
  });
  assert.deepEqual(answers, [
    [true, 1],
    [false, 2],
  ]);
  assert.deepEqual(opened, ['https://other.com/']);
});

it("hears Android's navigations, which it sends a JavaScript module by the view's name", async () => {
  const saved = host.RN$registerCallableModule;
  const modules = new Map<string, () => object>();
  host.RN$registerCallableModule = (name, factory) => void modules.set(name, factory);
  try {
    const { fixture } = await render(mod['TwoWebViews'] as Type<unknown>);
    const asking = screen.getByTestId('asking');
    const bare = screen.getByTestId('bare');
    const messaging = modules.get('RNCWebViewMessagingModule')?.() as Messaging | undefined;
    assert.ok(messaging, 'RNCWebViewMessagingModule is registered');
    const send = (node: typeof asking, lockIdentifier: number) =>
      messaging.onShouldStartLoadWithRequest({
        messagingModuleName: node.props['messagingModuleName'] as string,
        nativeEvent: { url: 'https://example.com/', lockIdentifier },
      });
    send(asking, 5);
    send(bare, 6);
    // A view no package named, as one react-native-webview's own JavaScript made, goes ahead.
    messaging.onShouldStartLoadWithRequest({
      messagingModuleName: 'Other',
      nativeEvent: { lockIdentifier: 7 },
    });
    assert.deepEqual((fixture.componentInstance as { asked(): string[] }).asked(), [
      'https://example.com/',
    ]);
    assert.deepEqual(answers, [
      [false, 5],
      [true, 6],
      [true, 7],
    ]);
  } finally {
    host.RN$registerCallableModule = saved;
  }
});
