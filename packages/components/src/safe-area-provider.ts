/**
 * The view that measures the safe area and reports it, for the layouts that need the numbers.
 *
 * ```html
 * <safe-area-provider>
 *   <native-stack-outlet />
 * </safe-area-provider>
 * ```
 *
 * One, at the root, wrapping everything. What it measures is its own frame and the insets around
 * it, which is why it has to be the thing filling the window rather than a view somewhere inside
 * it. It fills by default and paints nothing.
 *
 * **A `<safe-area-view>` needs one above it**, which is less obvious than it sounds. The native
 * view walks its superviews for a provider and falls back to reading its own insets - but only
 * once, as it enters the window, before it has been laid out, and nothing notifies it when they
 * change. With no provider it therefore insets by zero and looks like it is working, until a later
 * update to that view happens to re-read them and the content jumps.
 *
 * That is also why a presented screen needs its own: it is outside the stack's view tree, which
 * is the same reason it has no header. Give a modal a provider of its own with
 * `[reportInsets]="false"`, so its geometry stays out of the app-wide `SafeArea` while it is up.
 */
import {
  ApplicationRef,
  Component,
  DestroyRef,
  ElementRef,
  Renderer2,
  inject,
  input,
  type OnInit,
} from '@angular/core';
import { SafeArea, type Frame, type Insets } from '@ng-native/device';
import { Engine, claimHost, type HostNode } from '@ng-native/fabric';
import { initialWindowInsets, registerSafeAreaComponents } from './safe-area.ts';
import { booleanOr } from './transforms.ts';

/**
 * The insets, in the form the cascade carries: one custom property per edge, in points, and the
 * extent of a desktop window's title bar controls into the provider's pane from each side (zero in
 * the content pane beside a sidebar, which they do not reach, and on every OS that has none).
 */
function insetTokens(area: SafeArea): Record<string, { length: number }> {
  return tokensOf(area.insets(), area.titlebarLeading(), area.titlebarTrailing());
}

function tokensOf(
  insets: Insets,
  titlebarLeading = 0,
  titlebarTrailing = 0,
): Record<string, { length: number }> {
  return {
    '--safe-area-inset-titlebar-leading': { length: titlebarLeading },
    '--safe-area-inset-titlebar-trailing': { length: titlebarTrailing },
    '--safe-area-inset-top': { length: insets.top },
    '--safe-area-inset-right': { length: insets.right },
    '--safe-area-inset-bottom': { length: insets.bottom },
    '--safe-area-inset-left': { length: insets.left },
  };
}

interface InsetsChange {
  readonly insets: Insets;
  readonly frame: Frame;
  /** The desktop host's window controls' extent from each side of the pane. Absent elsewhere. */
  readonly titlebarLeading?: number;
  readonly titlebarTrailing?: number;
}

@Component({
  selector: 'safe-area-provider',
  template: '<ng-content />',
})
export class SafeAreaProvider implements OnInit {
  /**
   * Whether what this measures becomes `SafeArea.insets`. The app has one safe area; a second
   * provider inside a modal is there so native descendants can find one, not to redefine it.
   */
  readonly reportInsets = input(true, { transform: booleanOr(true) });

  private readonly area = inject(SafeArea);
  private readonly engine = inject(Engine, { optional: true });
  /** Whether this put the window's insets in the stylesheet, so its going takes them back out. */
  private seeded = false;

  constructor() {
    registerSafeAreaComponents();
    const host = inject(ElementRef).nativeElement as HostNode;
    claimHost(host);

    const { area, engine } = this;
    const app = inject(ApplicationRef);
    const stop = inject(Renderer2).listen(
      host,
      'insetsChange',
      (event: { nativeEvent?: InsetsChange }) => {
        const change = event?.nativeEvent;
        if (!change || !this.reportInsets()) return;
        area.report(
          change.insets,
          change.frame,
          this,
          change.titlebarLeading,
          change.titlebarTrailing,
        );
        // Also published to the stylesheet, where a padding that clears the home indicator
        // belongs. `env()` on the web; a seeded custom property here.
        engine?.updateTokens(insetTokens(area));
      },
    );
    inject(DestroyRef).onDestroy(() => {
      stop();
      // The whole app going takes `SafeArea` and the stylesheet with it: a restyle and a commit
      // of a tree on its way out would be all this did.
      if (app.injector.destroyed) return;
      // A provider that seeded the window's insets and went before reporting any leaves them to
      // nothing that would correct them, so they go as a reported value does.
      if (area.withdraw(this) || (this.seeded && !area.known())) {
        engine?.updateTokens(insetTokens(area));
      }
    });
  }

  /**
   * The window's insets as they are when the provider is created, in the stylesheet before the
   * first commit: a padding clearing the notch is drawn in the first frame, and native's first
   * report, the same numbers, has nothing to restyle. `SafeArea` still waits for that report. Only
   * from a provider that reports, as nothing else would correct them, and only until one has: the
   * read is a synchronous call to the main thread.
   */
  ngOnInit(): void {
    if (!this.reportInsets() || this.area.known()) return;
    const initial = initialWindowInsets();
    if (!initial) return;
    this.engine?.seedTokens(tokensOf(initial));
    this.seeded = true;
  }
}
