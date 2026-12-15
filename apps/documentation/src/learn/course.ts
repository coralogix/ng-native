/**
 * A lesson, loaded: its steps, its files and its checks. The order and titles are in `outline.ts`.
 *
 * Each lesson is a directory under `lessons/`: `lesson.md` (an introduction, then one `##`
 * section per step, each with a `**Task:**` line, a `**Try it:**` line and a `<!-- prompt: -->`
 * for a coding agent), `starter/` (the files as the lesson starts), `steps/<n>/` (the files as step
 * n leaves them, for every step but the last), `solution/` (the files as the last step leaves
 * them) and `checks.ts` (what each step asks for, as tests; see `check.ts`).
 */
import { LESSONS, type CourseLesson } from './outline.ts';
import type { Files } from './protocol.ts';
import type { DocModule } from '../content.ts';
import { CREATE_COMMAND } from '../landing/content.ts';
import { GITHUB_REPO } from '../site.ts';

/** A step of a lesson: a heading, the instructions under it, and the step as an agent prompt. */
export interface LessonStep {
  readonly title: string;
  readonly html: string;
  /**
   * The step said as a prompt for a coding agent working on the learner's own app, from the
   * step's `<!-- prompt: ... -->` line. The page offers it to copy, beside the instructions.
   */
  readonly prompt?: string;
}

export interface Lesson extends CourseLesson {
  readonly intro: string;
  readonly steps: readonly LessonStep[];
  readonly starter: Files;
  /**
   * The files as each step leaves them, one per step: what the Solution button puts in place.
   * The last is the lesson's `solution/`, which the checks type-check against.
   */
  readonly snapshots: readonly Files[];
  readonly checks: string;
  /** The file the preview mounts: the one exporting `App`. */
  readonly entry: string;
}

const pages = import.meta.glob<DocModule>('./lessons/*/lesson.md');
const starters = import.meta.glob<string>('./lessons/*/starter/*.ts', {
  query: '?raw',
  import: 'default',
});
const solutions = import.meta.glob<string>('./lessons/*/solution/*.ts', {
  query: '?raw',
  import: 'default',
});
const stepFiles = import.meta.glob<string>('./lessons/*/steps/*/*.ts', {
  query: '?raw',
  import: 'default',
});
const checkFiles = import.meta.glob<string>('./lessons/*/checks.ts', {
  query: '?raw',
  import: 'default',
});

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };

/** A heading's text as `marked` escaped it, back to the text: it is shown as text, not HTML. */
function decodeEntities(html: string): string {
  return html.replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ENTITIES[name]!);
}

const PROMPT = /<!--\s*prompt:\s*([\s\S]*?)\s*-->\s*/;

/**
 * A step's own paragraphs, marked for the page: `**Task:**` loses its label and becomes the line
 * that says what to do, and `**Try it:**` keeps its label as the line that invites a mistake.
 */
function markParagraphs(html: string): string {
  return html
    .replace(/<p><strong>Task:<\/strong>\s*/g, '<p class="learn-task">')
    .replace(/<p><strong>Try it:<\/strong>/g, '<p class="learn-try"><strong>Try it:</strong>');
}

/**
 * A lesson's page as an introduction and its steps. `build/markdown.ts` renders the whole file to
 * HTML with its headings given ids; a step is everything from one `<h2>` to the next, less its
 * prompt, which the page shows on its own.
 */
export function splitSteps(html: string): { intro: string; steps: LessonStep[] } {
  const [intro = '', ...sections] = html.split(/(?=<h2[\s>])/);
  const steps = sections.map((section) => {
    const heading = /^<h2[^>]*>([\s\S]*?)<\/h2>/.exec(section);
    const body = heading ? section.slice(heading[0].length) : section;
    const prompt = PROMPT.exec(body);
    return {
      title: decodeEntities((heading?.[1] ?? '').replace(/<[^>]+>/g, '')).trim(),
      html: markParagraphs(prompt ? body.replace(prompt[0], '') : body),
      ...(prompt ? { prompt: prompt[1]!.replace(/\s+/g, ' ') } : {}),
    };
  });
  return { intro, steps };
}

/** Editor tab order: `app.ts` first, test files last, the rest by name between. */
export function orderFiles(files: Files): string[] {
  const rank = (name: string) => (name === 'app.ts' ? 0 : name.endsWith('.spec.ts') ? 2 : 1);
  return Object.keys(files).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

async function filesIn(
  modules: Record<string, () => Promise<string>>,
  directory: string,
): Promise<Record<string, string>> {
  const entries = Object.entries(modules).filter(([path]) => path.startsWith(directory));
  const loaded = await Promise.all(entries.map(async ([path, load]) => [path, await load()]));
  return Object.fromEntries(loaded.map(([path, text]) => [path!.slice(directory.length), text!]));
}

export { COURSE_TITLE, LESSONS, type CourseLesson } from './outline.ts';

/**
 * What a step's prompt needs in front of it so it works in an empty folder: create the app, then
 * bring `src/app` to where the step starts (the lesson's `starter/`, or the step before's files),
 * with Tailwind set up from the lesson that brings it in. An agent in an app that already exists
 * skips it.
 */
export function setupPrompt(slug: string, step: number): string {
  const at = LESSONS.findIndex((lesson) => lesson.slug === slug);
  const tailwind = LESSONS.findIndex((lesson) => lesson.slug === 'tailwind-and-platforms');
  const files = `${GITHUB_REPO}/tree/main/apps/documentation/src/learn/lessons/${slug}/${
    step === 0 ? 'starter' : `steps/${step}`
  }`;
  return (
    `If this folder has no Angular Native app yet, create one with \`${CREATE_COMMAND}\` and work ` +
    `in my-app: copy the files in ${files} into src/app, replacing app.ts, and delete ` +
    `src/app/app.test.ts, which tests the template's screen.` +
    (at >= tailwind
      ? ' Set up @ng-native/tailwind as https://ng-native.com/packages/tailwind describes.'
      : '') +
    ' Then:'
  );
}

export async function loadLesson(slug: string): Promise<Lesson | undefined> {
  const entry = LESSONS.find((lesson) => lesson.slug === slug && !lesson.planned);
  const directory = `./lessons/${slug}/`;
  const page = pages[`${directory}lesson.md`];
  const checks = checkFiles[`${directory}checks.ts`];
  if (!entry || !page || !checks) return undefined;
  const [doc, starter, checkSource] = await Promise.all([
    page(),
    filesIn(starters, `${directory}starter/`),
    checks(),
  ]);
  const html = doc.blocks.map((block) => (block.kind === 'html' ? block.html : '')).join('');
  const { intro, steps } = splitSteps(html);
  const snapshots = await Promise.all(
    steps.map((_, index) =>
      index === steps.length - 1
        ? filesIn(solutions, `${directory}solution/`)
        : filesIn(stepFiles, `${directory}steps/${index + 1}/`),
    ),
  );
  return {
    ...entry,
    intro,
    steps,
    starter,
    snapshots,
    checks: checkSource,
    entry: 'app.ts',
  };
}
