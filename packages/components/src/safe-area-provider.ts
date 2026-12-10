/**
 * A view that measures the safe area for what is inside it, for a screen outside the window's
 * own view tree.
 *
 * ```html
 * <safe-area-provider [reportInsets]="false">
 *   <safe-area-view [edges]="['bottom']">...</safe-area-view>
 * </safe-area-provider>
 * ```
 *
 * The window's root already has one: the platform puts it there wherever
 * `react-native-safe-area-context` is installed, on iOS, Android, macOS and Linux. What a provider
 * measures is its own frame and the insets around it, which is why that one fills the window.
 *
 * **A `<safe-area-view>` needs one above it.** The native view walks its superviews for a
 * provider and falls back to reading its own insets - but only once, as it enters the window,
 * before it has been laid out, and nothing notifies it when they change. A presented screen is
 * outside the window's view tree, which is the same reason it has no header, so a modal or sheet
 * needs a provider of its own. Give it `[reportInsets]="false"`, so its geometry stays out of the
 * app-wide `SafeArea` while it is up.
 *
 * One written at the root of an app measures what the platform's does and reports nothing.
 */
import {
  ApplicationRef,
  Component,
  DestroyRef,
  ElementRef,
  Renderer2,
  inject,
  input,
} from '@angular/core';
import { SafeArea, type InsetsChange } from '@ng-native/device';
import { claimHost, type HostNode } from '@ng-native/fabric';
import { registerSafeAreaComponents } from './safe-area.ts';
import { booleanOr } from './transforms.ts';

@Component({
  selector: 'safe-area-provider',
  template: '<ng-content />',
})
export class SafeAreaProvider {
  /**
   * Whether what this measures becomes `SafeArea.insets`. The app has one safe area; a second
   * provider inside a modal is there so native descendants can find one, not to redefine it.
   */
  readonly reportInsets = input(true, { transform: booleanOr(true) });

  constructor() {
    registerSafeAreaComponents();
    const host = inject(ElementRef).nativeElement as HostNode;
    claimHost(host);

    const area = inject(SafeArea);
    // The platform's provider around the window's root reports the window's safe area already.
    const rooted = inject(SafeArea.ROOT_PROVIDER);
    const app = inject(ApplicationRef);
    const stop = inject(Renderer2).listen(
      host,
      'insetsChange',
      (event: { nativeEvent?: InsetsChange }) => {
        const change = event?.nativeEvent;
        if (!change || rooted || !this.reportInsets()) return;
        area.report(
          change.insets,
          change.frame,
          this,
          change.titlebarLeading,
          change.titlebarTrailing,
        );
      },
    );
    inject(DestroyRef).onDestroy(() => {
      stop();
      // The whole app going takes `SafeArea` and the stylesheet with it: a restyle and a commit
      // of a tree on its way out would be all this did.
      if (!app.injector.destroyed) area.withdraw(this);
    });
  }
}
