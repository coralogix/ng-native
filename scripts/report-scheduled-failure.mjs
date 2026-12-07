/**
 * Files an issue for a scheduled run that failed: a new one the first time, and a comment on the
 * one already open for the same title after that, so a workflow that fails every night is one
 * issue and not one a night. `.github/actions/report-scheduled-failure` runs it.
 *
 * Usage, with `GH_TOKEN` (`issues: write`) and `GITHUB_REPOSITORY` in the environment:
 *
 *   node scripts/report-scheduled-failure.mjs --title <title> --run <url> [--body <text>]
 *     [--label ci] [--quiet-hours 12]
 *
 * An open issue touched within `--quiet-hours` gets no comment, so a workflow that runs every half
 * hour does not comment every half hour. A failed or malformed `gh` response throws: a list that
 * could not be read is never taken for no open issue, which would open a duplicate.
 */
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

/**
 * @param {string[]} args
 * @returns {string}
 */
function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/**
 * The open issue with exactly this title, or undefined. Throws when the list is not a list.
 *
 * @param {(args: string[]) => string} run
 * @param {string} title
 * @returns {{ number: number, title: string, updatedAt: string } | undefined}
 */
export function findOpenIssue(run, title) {
  // The search is fuzzy and the title must match exactly. A limit past the default 30, so a
  // crowded tracker does not push the issue out of the list.
  const listed = JSON.parse(
    run([
      'issue',
      'list',
      '--state',
      'open',
      '--limit',
      '100',
      '--search',
      `"${title}" in:title`,
      '--json',
      'number,title,updatedAt',
    ]),
  );
  if (!Array.isArray(listed)) throw new Error('gh issue list did not return a list.');
  return listed.find((issue) => issue.title === title);
}

/**
 * Opens an issue, or comments on the open one.
 *
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.run the URL of the failed run
 * @param {string} [options.body] what the new issue says besides the run
 * @param {string} [options.label]
 * @param {number} [options.quietHours] no comment on an issue touched this recently
 * @param {(args: string[]) => string} [options.gh]
 * @param {() => number} [options.now]
 * @returns {'created' | 'commented' | 'quiet'}
 */
export function reportFailure({
  title,
  run,
  body = '',
  label = 'ci',
  quietHours = 0,
  gh: call = gh,
  now = Date.now,
}) {
  if (!title) throw new Error('A title is required.');
  if (!run) throw new Error('The run URL is required.');
  const open = findOpenIssue(call, title);
  if (open) {
    const age = now() - Date.parse(open.updatedAt);
    if (Number.isNaN(age)) throw new Error(`Issue #${open.number} has no usable updatedAt.`);
    if (age < quietHours * 3_600_000) return 'quiet';
    call(['issue', 'comment', String(open.number), '--body', `Still failing: ${run}`]);
    return 'commented';
  }
  call([
    'issue',
    'create',
    '--title',
    title,
    '--label',
    label,
    '--body',
    [body, `Run: ${run}`].filter(Boolean).join('\n\n'),
  ]);
  return 'created';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      title: { type: 'string' },
      run: { type: 'string' },
      body: { type: 'string' },
      label: { type: 'string' },
      'quiet-hours': { type: 'string' },
    },
  });
  const result = reportFailure({
    title: values.title ?? '',
    run: values.run ?? '',
    body: values.body,
    label: values.label,
    quietHours: values['quiet-hours'] === undefined ? undefined : Number(values['quiet-hours']),
  });
  console.log(result);
}
