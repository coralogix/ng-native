import { Component, signal } from '@angular/core';
import { Engine } from '@ng-native/fabric';
import { cleanup, render, settle } from '@ng-native/testing';
import { afterEach, describe, expect, test } from 'vitest';
import { TooltipBubble } from './tooltip-bubble.ts';

@Component({
  selector: 'x-bubble-host',
  imports: [TooltipBubble],
  template: `<x-tooltip-bubble
    text="Saved"
    side="top"
    [arrow]="12"
    [state]="state()"
    motion="normal"
  />`,
})
class Host {
  readonly state = signal<'open' | 'closed'>('open');
}

/** The clock, moved by hand: one for the file, as the engine keeps the first one it is given. */
let time = 1000;

/** The bubble rendered open, with Reduce Motion on or off. */
async function bubble(reducedMotion: boolean) {
  const app = await render(Host, { now: () => time });
  const engine = app.componentRef.injector.get(Engine);
  // As the OS setting reaches it while the app runs.
  engine.updateConditions({ width: 400, height: 800, colorScheme: 'light', reducedMotion });
  const tip = () => app.getByTestId('tip').props;
  const tick = async (ms: number) => {
    time += ms;
    engine.advanceAnimations();
    engine.commit();
    await settle();
  };
  // A frame drawn since it was made: a view no frame has drawn starts no transition.
  await new Promise((done) => setTimeout(done, 20));
  await tick(1000);
  return { app, tip, tick };
}

/** How far the bubble is scaled across: the product of its transform's scales, as committed. */
function scaleOf(props: Record<string, unknown>): number {
  const entries = (props['transform'] ?? []) as Record<string, number>[];
  return entries.reduce((product, entry) => product * (entry['scaleX'] ?? entry['scale'] ?? 1), 1);
}

afterEach(cleanup);

describe("the canary's tooltip bubble closing", () => {
  test('fades and scales out', async () => {
    const { app, tip, tick } = await bubble(false);
    app.instance.state.set('closed');
    await tick(0);
    await tick(50);
    expect(tip()['opacity']).toBeGreaterThan(0);
    expect(tip()['opacity']).toBeLessThan(1);
    expect(scaleOf(tip())).toBeGreaterThan(0.9);
    expect(scaleOf(tip())).toBeLessThan(1);
    await tick(100);
    expect(tip()['opacity']).toBe(0);
    expect(scaleOf(tip())).toBeCloseTo(0.9);
  });

  test('with Reduce Motion on, still fades out, and does not scale', async () => {
    const { app, tip, tick } = await bubble(true);
    app.instance.state.set('closed');
    await tick(0);
    expect(scaleOf(tip())).toBe(1);
    await tick(50);
    expect(tip()['opacity']).toBeGreaterThan(0);
    expect(tip()['opacity']).toBeLessThan(1);
    expect(scaleOf(tip())).toBe(1);
    await tick(100);
    expect(tip()['opacity']).toBe(0);
    expect(scaleOf(tip())).toBe(1);
  });
});
