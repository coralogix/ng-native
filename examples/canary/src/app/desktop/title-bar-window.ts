import { Component, inject, signal } from '@angular/core';
import { Pressable, SafeAreaProvider, Text, View } from '@ng-native/components';
import { SafeArea } from '@ng-native/device';

/**
 * A window whose content runs under a transparent title bar. Its top row fills the title bar's
 * strip, padded clear of the window controls by the title-bar insets, so its two labels sit beside
 * the controls on whichever side the OS puts them. The strip is the window's drag region, and the
 * pressable in it keeps its own clicks.
 */
@Component({
  selector: 'x-title-bar-window',
  imports: [Pressable, SafeAreaProvider, Text, View],
  template: `
    <safe-area-provider>
      <view class="title-bar-window">
        <view class="title-bar-strip" testID="drag-strip">
          <text class="title-bar-chip">{{ area.titlebarLeading() }}</text>
          <pressable testID="strip-press" (press)="presses.set(presses() + 1)">
            <text class="title-bar-chip">Pressed {{ presses() }}</text>
          </pressable>
          <text class="title-bar-chip">{{ area.titlebarTrailing() }}</text>
        </view>
        <text class="body">
          The content runs under the title bar. The blue strip is the title bar's height, and its
          labels say how far the window controls reach in from each side. Dragging the strip moves
          the window, double-clicking it does what double-clicking a title bar does, and the
          pressable in it counts its own presses.
        </text>
      </view>
    </safe-area-provider>
  `,
  styles: `
    .title-bar-window {
      flex: 1;
      background-color: #eef3ff;
      gap: 12px;
    }
    .title-bar-strip {
      flex-direction: row;
      justify-content: space-between;
      align-items: center;
      background-color: #c9dbff;
      app-region: drag;
      height: var(--safe-area-inset-top);
      padding-inline-start: var(--safe-area-inset-titlebar-leading);
      padding-inline-end: var(--safe-area-inset-titlebar-trailing);
    }
    .title-bar-chip {
      font-size: 12px;
      font-weight: 600;
      color: #1d4ed8;
      padding: 2px 8px;
    }
    .body {
      font-size: 14px;
      padding: 0 16px;
    }
  `,
})
export class TitleBarWindow {
  protected readonly area = inject(SafeArea);
  protected readonly presses = signal(0);
}
