import { Component, viewChild } from '@angular/core';
import { OverlayOutlet } from '@ng-native/components';
import { measure, render, screen, type Frame } from '@ng-native/testing/device';
import { OverlayAnimationsDemo } from '../app/overlays/overlay-animations-page.ts';
import { TooltipBubble } from '../app/overlays/tooltip-bubble.ts';

/** The canary's animation demo with an outlet of its own, drawing the app's tooltip bubble. */
@Component({
  selector: 'test-overlay-animations',
  imports: [OverlayAnimationsDemo, OverlayOutlet, TooltipBubble],
  template: `
    <x-overlay-animations-demo />
    <overlay-outlet>
      <ng-template
        let-text
        let-data="data"
        let-side="side"
        let-arrow="arrow"
        let-availableWidth="availableWidth"
        let-state="state"
      >
        <x-tooltip-bubble
          [text]="text"
          [side]="side"
          [arrow]="arrow"
          [availableWidth]="availableWidth"
          [state]="state"
          [motion]="data?.motion ?? null"
        />
      </ng-template>
    </overlay-outlet>
  `,
})
export class OverlayAnimationRun {
  readonly demo = viewChild.required(OverlayAnimationsDemo);
}

/** One frame's reading: how many bubbles are drawn, and where the first and its arrow are. */
export interface Sample {
  t: number;
  tips: number;
  tip: Frame | null;
  arrow: Frame | null;
}

const frame = () => new Promise<void>((resolve) => setTimeout(resolve, 16));
const all = { includeHiddenElements: true };

/** Reads every frame for `ms`. */
async function sample(ms: number): Promise<Sample[]> {
  const out: Sample[] = [];
  const start = Date.now();
  while (Date.now() - start < ms) {
    await frame();
    const tips = screen.queryAllByTestId('tip', all);
    const arrows = screen.queryAllByTestId('arrow', all);
    out.push({
      t: Date.now() - start,
      tips: tips.length,
      tip: tips[0] ? measure(tips[0]) : null,
      arrow: arrows[0] ? measure(arrows[0]) : null,
    });
  }
  return out;
}

/** Plays every case of the demo, reading each frame while each step moves. */
export async function runAll(): Promise<Record<string, Sample[]>> {
  const { instance } = await render(OverlayAnimationRun);
  const steps: Record<string, Sample[]> = {};
  await instance.demo().play(async (name, ms) => void (steps[name] = await sample(ms)));
  return steps;
}
