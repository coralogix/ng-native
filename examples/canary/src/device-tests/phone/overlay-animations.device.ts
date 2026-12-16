import { describe, expect, it } from 'vitest';
import { runAll } from '../overlay-animation-run.ts';
import { checkRun } from '../overlay-animation-checks.ts';

describe('overlays animating', () => {
  it('animates every case, drawn until each leave ends, never twice', async () => {
    const steps = await runAll();
    console.log('OVERLAY-ANIMATION-SAMPLES ' + JSON.stringify(steps));
    expect(checkRun(steps)).toEqual([]);
  }, 60_000);
});
