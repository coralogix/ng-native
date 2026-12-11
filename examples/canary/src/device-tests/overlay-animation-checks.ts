import type { Sample } from './overlay-animation-run.ts';

/**
 * What every run must show, as a list of what failed: a bubble drawn at once and still drawn for a
 * while after each close, gone at the end of each close, and never two at a time.
 */
export function checkRun(steps: Record<string, Sample[]>): string[] {
  const failed: string[] = [];
  for (const [name, samples] of Object.entries(steps)) {
    if (samples.some((one) => one.tips > 1)) failed.push(`${name}: two bubbles drawn`);
    const closing = / out$|: close$|hide B$/.test(name);
    if (closing) {
      const drawnFor = samples.filter((one) => one.tips > 0).at(-1)?.t ?? 0;
      if (drawnFor < 60) {
        // When it was next read, and the longest wait between readings: a long wait says the
        // script stalled while the leave played out, a short one that the leave was cut.
        const next = samples.find((one) => one.t > drawnFor)?.t;
        const wait = Math.max(...samples.map((one, i) => one.t - (samples[i - 1]?.t ?? 0)));
        failed.push(
          `${name}: gone after ${drawnFor}ms, before its leave ended (next read at ${next}ms, longest wait between reads ${wait}ms)`,
        );
      }
      if (samples.at(-1)!.tips !== 0) failed.push(`${name}: still drawn at the end`);
    }
    if (name.startsWith('reopen: close, open again') && samples.at(-1)!.tips !== 1) {
      failed.push(`${name}: not open after opening again`);
    }
  }
  return failed;
}
