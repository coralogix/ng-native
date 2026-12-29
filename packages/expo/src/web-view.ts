/**
 * `<web-view>`, `react-native-webview`'s view, that loads a page without a handler of the app's.
 *
 * The native view holds every navigation, the first one too, until the app answers its
 * `shouldStartLoadWithRequest` event through `RNCWebViewModule`, as React's `WebView` component
 * does for you. A template that never answers gets a blank view and no error. Importing this
 * claims the element, so no `registerNativeViews` call is needed, and lets each navigation to an
 * origin `originWhitelist` lists go ahead, as React's `WebView` does, unless the template binds
 * `(shouldStartLoadWithRequest)`: then the app answers, with `allowNavigation(event, start)`.
 *
 * Android does not send the view the event. It calls a JavaScript module by the name the view is
 * given, which this registers, and the event is dispatched on the view from there.
 *
 * Inputs other than `originWhitelist` are not declared: each prop the template binds goes straight
 * to the node.
 */
import {
  DestroyRef,
  Directive,
  ElementRef,
  EventEmitter,
  inject,
  Injector,
  input,
  Output,
  Renderer2,
} from '@angular/core';
import { DeepLinks } from '@ng-native/device';
import { Engine, type EngineNode, type NativeSyntheticEvent } from '@ng-native/fabric';
import { claimNativeView } from './community-views.ts';

/** A navigation the view holds until the app answers it. */
export type WebViewNavigationEvent = NativeSyntheticEvent<{
  readonly url: string;
  readonly navigationType?: string;
  readonly isTopFrame?: boolean;
  readonly lockIdentifier: number;
}>;

interface Host {
  __turboModuleProxy?: (name: string) => unknown;
  nativeModuleProxy?: Record<string, unknown>;
  RN$registerCallableModule?: (name: string, factory: () => object) => void;
  [ROUTES]?: Set<WebViewRoutes>;
}

const host = globalThis as Host;

/** Lets the navigation `event` holds go ahead, or not. */
export function allowNavigation(event: WebViewNavigationEvent, start: boolean): void {
  answer(event.nativeEvent?.lockIdentifier, start);
}

function answer(lock: number | undefined, start: boolean): void {
  if (lock === undefined) return;
  const module = (host.__turboModuleProxy?.('RNCWebViewModule') ??
    host.nativeModuleProxy?.['RNCWebViewModule']) as
    { shouldStartLoadWithLockIdentifier?: (start: boolean, lock: number) => void } | undefined;
  module?.shouldStartLoadWithLockIdentifier?.(start, lock);
}

/** What Android sends `RNCWebViewMessagingModule`: the view's name, and the event. */
export interface SentToWebViewModule {
  readonly messagingModuleName?: string;
  readonly nativeEvent?: { readonly lockIdentifier?: number; readonly [key: string]: unknown };
}

/** What a package hears for the web views it named. */
export interface WebViewRoute {
  shouldStart?(sent: SentToWebViewModule): void;
  message?(sent: SentToWebViewModule): void;
}

/**
 * The routes of one package, by a view's `messagingModuleName`. Each package that names web views
 * (this one, `@ng-native/web-compat`) adds one to a set kept on the global, so whichever registers
 * `RNCWebViewMessagingModule` last, every view is still heard.
 */
export type WebViewRoutes = (name: string) => WebViewRoute | undefined;

const ROUTES = Symbol.for('ng-native.webViewRoutes');

/**
 * Hear Android's web view events for the views `routes` names. A navigation no package claims goes
 * ahead, as react-native-webview's own module lets it. Answers what stops hearing them.
 */
export function routeWebViewEvents(routes: WebViewRoutes): () => void {
  const all = (host[ROUTES] ??= new Set());
  all.add(routes);
  const find = (sent: SentToWebViewModule) => {
    for (const each of host[ROUTES] ?? []) {
      const route = each(sent.messagingModuleName ?? '');
      if (route) return route;
    }
    return undefined;
  };
  host.RN$registerCallableModule?.('RNCWebViewMessagingModule', () => ({
    onShouldStartLoadWithRequest(sent: SentToWebViewModule) {
      const route = find(sent);
      if (route?.shouldStart) route.shouldStart(sent);
      else answer(sent.nativeEvent?.lockIdentifier, true);
    },
    onMessage: (sent: SentToWebViewModule) => find(sent)?.message?.(sent),
  }));
  return () => void all.delete(routes);
}

/** React's WebView's default: pages on the web, and none on another scheme. */
const DEFAULT_ORIGINS = ['http://*', 'https://*'];

/**
 * Whether `url` is from an origin the list allows, read as React's WebView reads it: each entry a
 * prefix of the origin with `*` for anything, and `about:blank` always allowed.
 */
export function originAllowed(url: string, origins: readonly string[]): boolean {
  const origin = /^[A-Za-z][A-Za-z0-9+\-.]+:(\/\/)?[^/]*/.exec(url)?.[0];
  if (!origin) return true;
  return ['about:blank', ...origins].some((entry) =>
    new RegExp(`^${entry.replace(/[|\\{}()[\]^$+?.]/g, '\\$&').replace(/\*/g, '.*')}`).test(origin),
  );
}

/** Each web view by the name Android calls it by. */
const byName = new Map<string, WebView>();
let count = 0;
let routing = false;

@Directive({
  selector: 'web-view',
  host: { '[messagingModuleName]': 'name', '[originWhitelist]': 'originWhitelist()' },
})
export class WebView {
  /** The origins a navigation goes ahead to with no handler bound; others open in the browser. */
  readonly originWhitelist = input<readonly string[] | undefined>(undefined);

  /**
   * Each navigation the view holds. Bound, the app answers each with `allowNavigation`; unbound,
   * each to an origin `originWhitelist` lists goes ahead.
   *
   * ponytail: an EventEmitter, not output(), for `observed`: whether the template binds it. It never
   * emits, as Angular hands a template binding the node's own event too.
   */
  @Output() readonly shouldStartLoadWithRequest = new EventEmitter<WebViewNavigationEvent>();

  private readonly node = inject(ElementRef).nativeElement as EngineNode;
  private readonly engine = inject(Engine);
  private readonly injector = inject(Injector);
  protected readonly name = `NgNativeWebView${++count}`;

  constructor() {
    claimNativeView('web-view');
    // Once, where there is a JavaScript module registry to register in: React Native's.
    if (!routing && host.RN$registerCallableModule) {
      routeWebViewEvents((name) => byName.get(name));
      routing = true;
    }
    byName.set(this.name, this);
    // On the node, not as a host listener, which would listen to the output of the same name.
    inject(Renderer2).listen(
      this.node,
      'shouldStartLoadWithRequest',
      (event: WebViewNavigationEvent) => this.decide(event),
    );
    inject(DestroyRef).onDestroy(() => byName.delete(this.name));
  }

  /** Android's navigation, dispatched on the view as iOS sends it. */
  shouldStart(sent: SentToWebViewModule): void {
    this.engine.dispatchEvent(this.node, 'topShouldStartLoadWithRequest', sent.nativeEvent ?? {});
  }

  /** A navigation with no handler bound: to a listed origin it goes ahead, and others open outside. */
  private decide(event: WebViewNavigationEvent): void {
    // A template binding gets the node's event itself; the output only says one is there.
    if (this.shouldStartLoadWithRequest.observed) return;
    const url = event.nativeEvent?.url ?? '';
    const allowed = originAllowed(url, this.originWhitelist() ?? DEFAULT_ORIGINS);
    allowNavigation(event, allowed);
    // As React's WebView does: a link to another app, such as mailto:, opens in that app.
    if (!allowed) this.injector.get(DeepLinks).open(url);
  }
}
