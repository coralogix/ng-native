/**
 * `<web-view>`, `react-native-webview`'s view, that loads a page without a handler of the app's.
 *
 * The native view holds every navigation, the first one too, until the app answers its
 * `shouldStartLoadWithRequest` event through `RNCWebViewModule`, as React's `WebView` component
 * does for you. A template that never answers gets a blank view and no error. Importing this
 * claims the element, so no `registerNativeViews` call is needed, and lets each navigation go
 * ahead unless the template binds `(shouldStartLoadWithRequest)`: then the app answers, with
 * `allowNavigation(event, start)`.
 *
 * Inputs are not declared: each prop the template binds goes straight to the node.
 */
import { Directive, ElementRef, EventEmitter, inject, Output, Renderer2 } from '@angular/core';
import type { NativeSyntheticEvent } from '@ng-native/fabric';
import { claimNativeView } from './community-views.ts';

/** A navigation the view holds until the app answers it. */
export type WebViewNavigationEvent = NativeSyntheticEvent<{
  readonly url: string;
  readonly navigationType?: string;
  readonly isTopFrame?: boolean;
  readonly lockIdentifier: number;
}>;

/** Lets the navigation `event` holds go ahead, or not. */
export function allowNavigation(event: WebViewNavigationEvent, start: boolean): void {
  const lock = event.nativeEvent?.lockIdentifier;
  if (lock === undefined) return;
  const host = globalThis as {
    __turboModuleProxy?: (name: string) => unknown;
    nativeModuleProxy?: Record<string, unknown>;
  };
  const module = (host.__turboModuleProxy?.('RNCWebViewModule') ??
    host.nativeModuleProxy?.['RNCWebViewModule']) as
    { shouldStartLoadWithLockIdentifier?: (start: boolean, lock: number) => void } | undefined;
  module?.shouldStartLoadWithLockIdentifier?.(start, lock);
}

@Directive({ selector: 'web-view' })
export class WebView {
  /**
   * Each navigation the view holds. Bound, the app answers each with `allowNavigation`; unbound,
   * each goes ahead.
   *
   * ponytail: an EventEmitter, not output(), for `observed`: whether the template binds it. It never
   * emits, as Angular hands a template binding the node's own event too.
   */
  @Output() readonly shouldStartLoadWithRequest = new EventEmitter<WebViewNavigationEvent>();

  constructor() {
    claimNativeView('web-view');
    // On the node, not as a host listener, which would listen to the output of the same name.
    inject(Renderer2).listen(
      inject(ElementRef).nativeElement,
      'shouldStartLoadWithRequest',
      (event: WebViewNavigationEvent) => {
        // A template binding gets the node's event itself; the output only says one is there.
        if (!this.shouldStartLoadWithRequest.observed) allowNavigation(event, true);
      },
    );
  }
}
