import { Component, signal } from '@angular/core';
import { allowNavigation, WebView, type WebViewNavigationEvent } from '../../expo/src/web-view.ts';

/** A web view as an app writes it: imported, never registered by hand, with no navigation handler. */
@Component({
  selector: 'x-bare-web-view',
  imports: [WebView],
  template: `<web-view nativeID="page" [newSource]="{ uri: 'https://example.com/' }" />`,
})
export class BareWebView {}

/** One whose template answers each navigation itself, refusing them. */
@Component({
  selector: 'x-asking-web-view',
  imports: [WebView],
  template: `<web-view nativeID="page" (shouldStartLoadWithRequest)="ask($event)" />`,
})
export class AskingWebView {
  readonly asked = signal<string[]>([]);
  ask(event: WebViewNavigationEvent): void {
    this.asked.update((urls) => [...urls, event.nativeEvent.url]);
    allowNavigation(event, false);
  }
}

/** One that loads only pages from one origin. */
@Component({
  selector: 'x-listed-web-view',
  imports: [WebView],
  template: `<web-view nativeID="page" [originWhitelist]="['https://example.com']" />`,
})
export class ListedWebView {}

/** One view that answers its navigations itself, refusing them, beside one that does not. */
@Component({
  selector: 'x-two-web-views',
  imports: [WebView],
  template: `
    <web-view nativeID="asking" (shouldStartLoadWithRequest)="ask($event)" />
    <web-view nativeID="bare" />
  `,
})
export class TwoWebViews extends AskingWebView {}
