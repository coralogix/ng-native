/**
 * An app on your phone in five minutes: from a prompt to an agent, to the app open on a phone.
 *
 * Four steps down the page, each with what to run beside it: the prompt, the test the agent runs,
 * `npm start` and Expo Go, then the commands for an Angular CLI or Nx workspace. The commands and
 * the prompt live in `content.ts`. The terminal lines under `npm start` are the ones Expo prints;
 * the QR code beside them is a sample, labelled as one: a real one holds the address of the computer
 * that printed it, so none could work from this page.
 */
import { Component, signal } from '@angular/core';
import { AGENT_PROMPT, FIRST_FIVE } from './content.ts';
import { LandingReveal } from './reveal.ts';

const SAMPLE_QR =
  'M0 0h7v1h-7zM8 0h5v1h-5zM14 0h2v1h-2zM18 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM8 1h3v1h-3zM12 1h2v1h-2zM15 1h2v1h-2zM18 1h1v1h-1zM24 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM11 2h1v1h-1zM15 2h1v1h-1zM18 2h1v1h-1zM20 2h3v1h-3zM24 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM9 3h3v1h-3zM13 3h2v1h-2zM18 3h1v1h-1zM20 3h3v1h-3zM24 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h1v1h-1zM15 4h1v1h-1zM18 4h1v1h-1zM20 4h3v1h-3zM24 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM8 5h2v1h-2zM12 5h5v1h-5zM18 5h1v1h-1zM24 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h7v1h-7zM10 7h1v1h-1zM14 7h3v1h-3zM0 8h1v1h-1zM5 8h2v1h-2zM8 8h1v1h-1zM11 8h2v1h-2zM15 8h3v1h-3zM20 8h1v1h-1zM24 8h1v1h-1zM1 9h2v1h-2zM7 9h1v1h-1zM10 9h4v1h-4zM15 9h3v1h-3zM19 9h2v1h-2zM23 9h1v1h-1zM3 10h4v1h-4zM8 10h2v1h-2zM12 10h1v1h-1zM16 10h1v1h-1zM18 10h2v1h-2zM0 11h1v1h-1zM5 11h1v1h-1zM7 11h1v1h-1zM12 11h1v1h-1zM16 11h6v1h-6zM0 12h1v1h-1zM3 12h1v1h-1zM6 12h1v1h-1zM8 12h2v1h-2zM12 12h2v1h-2zM15 12h3v1h-3zM19 12h1v1h-1zM21 12h3v1h-3zM1 13h1v1h-1zM5 13h1v1h-1zM7 13h1v1h-1zM9 13h3v1h-3zM14 13h2v1h-2zM19 13h2v1h-2zM22 13h2v1h-2zM2 14h1v1h-1zM4 14h1v1h-1zM6 14h2v1h-2zM10 14h2v1h-2zM13 14h7v1h-7zM21 14h1v1h-1zM23 14h2v1h-2zM0 15h3v1h-3zM5 15h1v1h-1zM8 15h1v1h-1zM10 15h2v1h-2zM13 15h1v1h-1zM17 15h1v1h-1zM21 15h4v1h-4zM0 16h1v1h-1zM2 16h3v1h-3zM6 16h1v1h-1zM8 16h7v1h-7zM16 16h9v1h-9zM8 17h3v1h-3zM16 17h1v1h-1zM20 17h1v1h-1zM23 17h1v1h-1zM0 18h7v1h-7zM14 18h3v1h-3zM18 18h1v1h-1zM20 18h1v1h-1zM24 18h1v1h-1zM0 19h1v1h-1zM6 19h1v1h-1zM8 19h3v1h-3zM12 19h1v1h-1zM15 19h2v1h-2zM20 19h1v1h-1zM22 19h3v1h-3zM0 20h1v1h-1zM2 20h3v1h-3zM6 20h1v1h-1zM9 20h1v1h-1zM11 20h3v1h-3zM15 20h6v1h-6zM22 20h3v1h-3zM0 21h1v1h-1zM2 21h3v1h-3zM6 21h1v1h-1zM11 21h1v1h-1zM13 21h9v1h-9zM23 21h1v1h-1zM0 22h1v1h-1zM2 22h3v1h-3zM6 22h1v1h-1zM10 22h5v1h-5zM16 22h1v1h-1zM18 22h2v1h-2zM21 22h2v1h-2zM0 23h1v1h-1zM6 23h1v1h-1zM8 23h1v1h-1zM11 23h2v1h-2zM14 23h4v1h-4zM20 23h1v1h-1zM22 23h1v1h-1zM24 23h1v1h-1zM0 24h7v1h-7zM8 24h8v1h-8zM19 24h2v1h-2zM22 24h3v1h-3z';

@Component({
  selector: 'landing-first-five',
  imports: [LandingReveal],
  template: `
    <section
      id="first-five"
      class="scroll-mt-20 border-t border-ink/15"
      aria-labelledby="first-five-title"
    >
      <div class="mx-auto max-w-[80rem] px-[var(--gutter)] py-24">
        <div class="max-w-[46rem]" landingReveal>
          <p class="landing-eyebrow">Get started</p>
          <h2
            id="first-five-title"
            class="landing-display mt-4 text-[clamp(2.2rem,4vw,3.2rem)] text-balance"
          >
            An app on your phone in five minutes.
          </h2>
        </div>

        <ol class="mt-12">
          <li class="first-five-step" landingReveal>
            <div>
              <span class="font-code text-sm text-ng-red-ink">01</span>
              <h3 class="landing-display mt-2 text-xl">Ask your agent</h3>
              <p class="mt-2 text-[0.9375rem] text-ink/70">
                Paste this into your coding agent. Change the red part to the app you want.
              </p>
            </div>
            <div class="code-sheet">
              <div class="code-sheet-head">
                <span class="code-sheet-file">prompt</span>
                <button type="button" class="landing-command-copy ml-auto" (click)="copyPrompt()">
                  {{ copied() ? 'Copied' : 'Copy' }}
                </button>
                <span class="sr-only" aria-live="polite">{{
                  copied() ? 'Copied to the clipboard' : ''
                }}</span>
              </div>
              <p class="setup-body !text-ink">
                {{ prompt.before }}<span class="is-ours">{{ prompt.fill }}</span
                >{{ prompt.after }}
              </p>
            </div>
          </li>

          <li class="first-five-step" landingReveal>
            <div>
              <span class="font-code text-sm text-ng-red-ink">02</span>
              <h3 class="landing-display mt-2 text-xl">It checks its own work</h3>
              <p class="mt-2 text-[0.9375rem] text-ink/70">
                Tests run in Node, with no simulator, so your agent finds its mistakes in seconds.
              </p>
            </div>
            <div class="code-sheet">
              <pre class="setup-body"><span aria-hidden="true">$ </span>{{ steps.test }}</pre>
            </div>
          </li>

          <li class="first-five-step" landingReveal>
            <div>
              <span class="font-code text-sm text-ng-red-ink">03</span>
              <h3 class="landing-display mt-2 text-xl">Open it in Expo Go</h3>
              <p class="mt-2 text-[0.9375rem] text-ink/70">
                Install the free <a class="landing-link" [href]="steps.expoGo">Expo Go</a> app,
                create an <a class="landing-link" [href]="steps.expoSignup">Expo account</a> and
                sign in once with <code>{{ steps.login }}</code
                >. Then run <code>{{ steps.start }}</code> and scan the QR code: with the Camera app
                on iPhone, or from inside Expo Go on Android.
              </p>
              <p class="mt-3 text-sm text-graphite">
                Not loading? Run <code>{{ steps.tunnel }}</code
                >.
              </p>
            </div>
            <div class="code-sheet">
              <pre
                class="setup-body !pb-0"
              ><span aria-hidden="true">$ </span>{{ steps.start }}</pre>
              <figure class="flex items-end gap-4 px-[1.1rem] pt-3">
                <svg
                  class="size-28 shrink-0 rounded-sm bg-white p-1.5"
                  viewBox="0 0 25 25"
                  shape-rendering="crispEdges"
                  role="img"
                  aria-label="A sample QR code"
                >
                  <path [attr.d]="sampleQr" fill="#0a0a0b" />
                </svg>
                <figcaption class="text-xs text-graphite">
                  Sample. Yours appears in your terminal.
                </figcaption>
              </figure>
              <pre
                class="setup-body !pt-3"
              ><span class="text-graphite">› Scan the QR code above to open in Expo Go.</span>
<span class="text-graphite">› Press i │ open iOS simulator</span>
<span class="text-graphite">› Press a │ open Android</span></pre>
            </div>
          </li>

          <li class="first-five-step" landingReveal>
            <div>
              <span class="font-code text-sm text-ng-red-ink">+</span>
              <h3 class="landing-display mt-2 text-xl">Already have an Angular workspace?</h3>
              <p class="mt-2 text-[0.9375rem] text-ink/70">
                Add the app as a project with the Angular CLI or Nx.
              </p>
            </div>
            <div class="code-sheet">
              <pre class="setup-body"><span aria-hidden="true">$ </span>{{ steps.schematics }}

<span class="text-graphite"># or with Nx</span>
@for (line of steps.nx; track line) {<span aria-hidden="true">$ </span>{{ line }}
}</pre>
            </div>
          </li>
        </ol>
      </div>
    </section>
  `,
})
export class LandingFirstFive {
  /** A sample QR code's dark cells, as one path on a 25 by 25 grid. It encodes nothing. */
  protected readonly sampleQr = SAMPLE_QR;
  protected readonly prompt = AGENT_PROMPT;
  protected readonly steps = FIRST_FIVE;
  protected readonly copied = signal(false);
  private reset?: ReturnType<typeof setTimeout>;

  protected async copyPrompt(): Promise<void> {
    try {
      await navigator.clipboard.writeText(
        AGENT_PROMPT.before + AGENT_PROMPT.fill + AGENT_PROMPT.after,
      );
    } catch {
      // No clipboard permission: the prompt is still selectable, so claim nothing.
      return;
    }
    this.copied.set(true);
    clearTimeout(this.reset);
    this.reset = setTimeout(() => this.copied.set(false), 1800);
  }
}
