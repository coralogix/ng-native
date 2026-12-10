import { Component, computed, input } from '@angular/core';
import { Text, View, type FloatingSide } from '@ng-native/components';

/**
 * The app's tooltip: a pill and an arrow, the half of a turned square that the arrow's box shows.
 * The box is `arrowSize` along the edge and half that deep; `arrow` moves it from the centre.
 * `<overlay-outlet>` in the app root draws it, and the device tests measure it.
 */
@Component({
  selector: 'x-tooltip-bubble',
  imports: [Text, View],
  template: `
    <view
      testID="tip"
      class="tip"
      [attr.data-side]="side()"
      [style.max-width.px]="availableWidth()"
    >
      <view
        testID="arrow"
        class="arrow"
        [style.left.px]="across() ? arrow() : null"
        [style.top.px]="across() ? null : arrow()"
        [style.width.px]="across() ? size() : size() / 2"
        [style.height.px]="across() ? size() / 2 : size()"
      >
        <view
          testID="point"
          class="point"
          [style.width.px]="square()"
          [style.height.px]="square()"
          [style.margin-top.px]="across() ? margin() : null"
          [style.margin-left.px]="across() ? null : margin()"
        ></view>
      </view>
      <view class="pill">
        <text class="label">{{ text() }}</text>
        @if (keys()) {
          <text class="keys">{{ keys() }}</text>
        }
      </view>
    </view>
  `,
  styles: `
    .tip {
      align-items: center;
    }
    .tip[data-side='top'] {
      flex-direction: column-reverse;
    }
    .tip[data-side='left'] {
      flex-direction: row-reverse;
    }
    .tip[data-side='right'] {
      flex-direction: row;
    }
    .pill {
      flex-direction: row;
      flex-shrink: 1;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background-color: #1c1c1e;
    }
    .label {
      flex-shrink: 1;
      color: white;
      font-size: 13px;
    }
    .keys {
      color: #a0a4ad;
      font-size: 13px;
    }
    .arrow {
      overflow: hidden;
      align-items: center;
    }
    .tip[data-side='left'] .arrow,
    .tip[data-side='right'] .arrow {
      align-items: flex-start;
      justify-content: center;
    }
    .point {
      background-color: #1c1c1e;
      transform: rotate(45deg);
    }
    @media (prefers-color-scheme: dark) {
      .pill,
      .point {
        background-color: #f2f2f7;
      }
      .label {
        color: #1c1c1e;
      }
      .keys {
        color: #5c606a;
      }
    }
  `,
})
export class TooltipBubble {
  readonly text = input.required<string>();
  readonly side = input.required<FloatingSide>();
  /** The trigger's centre less the bubble's, along its edge. */
  readonly arrow = input(0);
  readonly availableWidth = input<number | null>(null);
  readonly arrowSize = input(14);
  /** A shortcut shown after the text. */
  readonly keys = input<string | null>(null);

  protected readonly across = computed(() => this.side() === 'top' || this.side() === 'bottom');
  protected readonly size = computed(() => this.arrowSize());
  /** The turned square whose diagonal is the box's long side. */
  protected readonly square = computed(() => this.arrowSize() / Math.SQRT2);
  /**
   * Puts the square's centre on the box's edge next to the pill, so its far corner is the point:
   * the box's depth less half the square, or minus half the square when the pill comes first.
   */
  protected readonly margin = computed(() => {
    const half = this.square() / 2;
    const side = this.side();
    return side === 'bottom' || side === 'right' ? this.arrowSize() / 2 - half : -half;
  });
}
