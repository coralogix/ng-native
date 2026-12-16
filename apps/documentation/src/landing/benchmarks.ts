/**
 * The benchmarks: four results from `guide/benchmarks`, phones first and the desktop second.
 *
 * Each card is one result and the bar pair behind it, Angular Native against one other toolkit,
 * drawn to the larger of the two. `guide/benchmarks` has the rest, including where it is slower.
 * The numbers live in `content.ts`.
 */
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BENCHMARKS, LINKS } from './content.ts';
import { LandingReveal } from './reveal.ts';

@Component({
  selector: 'landing-benchmarks',
  imports: [LandingReveal, RouterLink],
  template: `
    <section
      id="benchmarks"
      class="scroll-mt-20 border-t border-ink/15"
      aria-labelledby="benchmarks-title"
    >
      <div class="mx-auto max-w-[80rem] px-[var(--gutter)] py-24">
        <div class="max-w-[46rem]" landingReveal>
          <p class="landing-eyebrow">Performance</p>
          <h2 id="benchmarks-title" class="landing-display mt-4 text-[clamp(2.2rem,4vw,3.2rem)]">
            Quick to start, quick to update.
          </h2>
          <p class="landing-prose mt-5">
            We built the same app in Angular Native and other toolkits, and timed each the same way.
          </p>
        </div>

        @for (group of groups; track group.title) {
          <div class="mt-12" landingReveal>
            <h3 class="landing-display text-xl">
              {{ group.title }}
              <span class="ml-2 font-body text-sm font-normal text-graphite">{{ group.note }}</span>
            </h3>
            @if (group.body; as body) {
              <p class="mt-2 text-[0.9375rem] text-ink/70">{{ body }}</p>
            }
            <ul class="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
              @for (result of group.results; track result.headline) {
                <li class="rounded-md bg-paper-light p-6 shadow-[var(--sheet-shadow)]">
                  <p class="landing-display text-[2.4rem] leading-none">{{ result.headline }}</p>
                  <p class="mt-2 text-[0.9375rem] text-ink/70">{{ result.body }}</p>
                  <dl class="mt-5 grid gap-2 text-sm">
                    <div class="bench-bar">
                      <dt>Angular Native</dt>
                      <dd class="bench-track" aria-hidden="true">
                        <span
                          class="bg-ng-red-ink"
                          [style.width.%]="share(result.ours, result)"
                        ></span>
                      </dd>
                      <dd class="text-right tabular-nums">{{ result.ours }} {{ result.unit }}</dd>
                    </div>
                    <div class="bench-bar text-graphite">
                      <dt>{{ result.against }}</dt>
                      <dd class="bench-track" aria-hidden="true">
                        <span
                          class="bg-ink/25"
                          [style.width.%]="share(result.theirs, result)"
                        ></span>
                      </dd>
                      <dd class="text-right tabular-nums">{{ result.theirs }} {{ result.unit }}</dd>
                    </div>
                  </dl>
                </li>
              }
            </ul>
          </div>
        }

        <a class="landing-link landing-more mt-10" [routerLink]="links.benchmarks">
          See all benchmarks
          <svg viewBox="0 0 16 16" class="size-4" aria-hidden="true">
            <path
              d="M3 8h9.5M9 4.5 12.5 8 9 11.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </a>
      </div>
    </section>
  `,
})
export class LandingBenchmarks {
  protected readonly links = LINKS;
  protected readonly groups: readonly {
    title: string;
    note: string;
    body?: string;
    results: (typeof BENCHMARKS)[keyof typeof BENCHMARKS];
  }[] = [
    {
      title: 'Editing a list on a phone',
      note: 'iOS simulator, 1,000 rows',
      body: 'Most screens in an app are lists that people tap, tick off and update.',
      results: BENCHMARKS.phone,
    },
    {
      title: 'Opening an app on the desktop',
      note: 'macOS',
      results: BENCHMARKS.desktop,
    },
  ];

  /** A bar's length, as a share of the longer bar in its pair. */
  protected share(value: number, result: { ours: number; theirs: number }): number {
    return (value / Math.max(result.ours, result.theirs)) * 100;
  }
}
