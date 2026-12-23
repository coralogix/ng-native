import { Component, computed, input } from '@angular/core';
import { Text, View, type FloatingSide } from '@ng-native/components';

/**
 * The app's tooltip: a pill and an arrow, the half of a turned square that the arrow's box shows.
 * The box is `arrowSize` along the edge and half that deep; `arrow` moves it from the centre.
 * The app root's `overlayTooltip` template draws it, and the device tests measure it.
 */
@Component({
  selector: 'x-tooltip-bubble',
  imports: [Text, View],
  template: `
    <view
      testID="tip"
      class="tip"
      [attr.data-side]="side()"
      [attr.data-state]="state()"
      [attr.data-motion]="motion()"
      [style.--arrow]="arrow() + 'px'"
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
        <ng-content />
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
    /*
     * Fades and scales in as it opens and out as it closes. It scales about the arrow's point
     * rather than the middle of the edge it is on, so the point stays on the trigger's centre line
     * in every frame, also when the bubble is shifted in from the screen's edge: over to the point,
     * scaled, and back. The edge is the transform-origin below.
     */
    .tip[data-motion] {
      transition-property: opacity, transform;
      transition-duration: 150ms;
      transition-timing-function: ease-out;
    }
    .tip[data-motion][data-side='top'],
    .tip[data-motion][data-side='bottom'] {
      transform: translateX(var(--arrow)) scale(1) translateX(calc(-1 * var(--arrow)));
    }
    .tip[data-motion][data-side='left'],
    .tip[data-motion][data-side='right'] {
      transform: translateY(var(--arrow)) scale(1) translateY(calc(-1 * var(--arrow)));
    }
    .tip[data-motion][data-state='closed'] {
      opacity: 0;
      transition-duration: 100ms;
      transition-timing-function: ease-in;
    }
    .tip[data-motion][data-state='closed'][data-side='top'],
    .tip[data-motion][data-state='closed'][data-side='bottom'] {
      transform: translateX(var(--arrow)) scale(0.9) translateX(calc(-1 * var(--arrow)));
    }
    .tip[data-motion][data-state='closed'][data-side='left'],
    .tip[data-motion][data-state='closed'][data-side='right'] {
      transform: translateY(var(--arrow)) scale(0.9) translateY(calc(-1 * var(--arrow)));
    }
    .tip[data-motion='slow'] {
      transition-duration: 600ms;
    }
    .tip[data-motion='slow'][data-state='closed'] {
      transition-duration: 400ms;
    }
    .tip[data-side='top'] {
      transform-origin: bottom;
    }
    .tip[data-side='bottom'] {
      transform-origin: top;
    }
    .tip[data-side='left'] {
      transform-origin: right;
    }
    .tip[data-side='right'] {
      transform-origin: left;
    }
    /* Reduce Motion: it fades in and out where it is, with no scale. */
    @media (prefers-reduced-motion: reduce) {
      .tip[data-motion][data-state][data-side] {
        transition-property: opacity;
        transform: none;
      }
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
  /** The overlay's `state`, for `motion`. */
  readonly state = input<'open' | 'closed'>('open');
  /** Fade and scale in and out, at this speed; none by default, for the device tests. */
  readonly motion = input<'normal' | 'slow' | null>(null);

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
