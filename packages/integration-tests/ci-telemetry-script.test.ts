/**
 * `scripts/ci-telemetry.mjs`: which pull requests a scheduled run sends to Coralogix, and that it
 * sends nothing when it could not read them all.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/ci-telemetry.mjs', import.meta.url));
const SINCE = '2026-12-10T10:00:00Z';
const UNTIL = '2026-12-10T10:30:00Z';

interface Pull {
  number: number;
  closed_at: string;
  updated_at: string;
}
interface GitHub {
  /** The answers to page 1, page 2 and so on of the closed pull requests, one per read of it. */
  pages: Record<number, Pull[][]>;
  /** The pull request whose details GitHub fails to answer. */
  failing?: number;
  /** The pull request with more reviews than one page of them. */
  long?: number;
}

const pull = (number: number, closed_at: string, updated_at = closed_at): Pull => ({
  number,
  closed_at,
  updated_at,
});
/** A full page of pull requests closed before the window and updated in it. */
const commented = (from: number) =>
  Array.from({ length: 100 }, (_, i) => pull(from + i, '2026-12-01T00:00:00Z', UNTIL));

/** Stands in for GitHub and Coralogix in the script's process, and prints each log it is sent. */
const stub = (github: GitHub) => `
const github = ${JSON.stringify(github)};
const reads = {};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
globalThis.fetch = async (address, init) => {
  const url = new URL(address);
  if (url.pathname === '/logs/v1/singles') {
    for (const log of JSON.parse(init.body)) console.log('SENT ' + log.text);
    return json({});
  }
  if (url.pathname.endsWith('/actions/runs')) {
    const at = '2026-12-10T10:20:00Z';
    const run = { id: 1, name: 'CI', run_attempt: 1, status: 'completed', conclusion: 'success',
      head_branch: 'main', event: 'push', created_at: at, run_started_at: at, updated_at: at };
    return json({ total_count: 1, workflow_runs: [run] });
  }
  if (url.pathname.endsWith('/jobs')) {
    const job = { id: 2, name: 'lint', conclusion: 'success', created_at: '2026-12-10T10:18:00Z',
      started_at: '2026-12-10T10:18:00Z', completed_at: '2026-12-10T10:20:00Z' };
    return json({ total_count: 1, jobs: [job] });
  }
  if (url.pathname === '/v1/traces' || url.pathname === '/v1/metrics') return new Response();
  if (url.pathname.endsWith('/pulls')) {
    const page = url.searchParams.get('page');
    const answers = github.pages[page] ?? [[]];
    reads[page] = (reads[page] ?? 0) + 1;
    return json(answers[Math.min(reads[page], answers.length) - 1]);
  }
  if (url.pathname === '/graphql') {
    const { number } = JSON.parse(init.body).variables;
    if (number === github.failing) return json({ message: 'rate limited' }, 403);
    const none = { totalCount: 0, nodes: [] };
    return json({ data: { repository: { pullRequest: {
      number, title: 'A change', state: 'MERGED', isDraft: false, additions: 1, deletions: 1,
      changedFiles: 1, createdAt: '2026-12-10T09:00:00Z', mergedAt: '2026-12-10T10:15:00Z',
      closedAt: '2026-12-10T10:15:00Z', author: { login: 'someone' }, commits: none, labels: none,
      reviews: number === github.long ? { totalCount: 101, nodes: [] } : none, reviewThreads: none,
    } } } });
  }
  return json({ message: 'unexpected ' + address }, 500);
};`;

function run(github: GitHub, command = 'all') {
  const result = spawnSync(
    process.execPath,
    [
      '--import',
      `data:text/javascript,${encodeURIComponent(stub(github))}`,
      script,
      command,
      `--since=${SINCE}`,
      `--until=${UNTIL}`,
    ],
    {
      encoding: 'utf8',
      timeout: 60_000,
      env: { ...process.env, GITHUB_TOKEN: 'token', CORALOGIX_SEND_DATA_KEY: 'key' },
    },
  );
  const logs = [...result.stdout.matchAll(/^SENT (.*)$/gm)].map(
    ([, text]) => JSON.parse(text) as { event: string; pr: number; hours_to_merge: number },
  );
  return {
    status: result.status,
    output: result.stdout + result.stderr,
    sent: logs.filter(({ event }) => event === 'pull_request'),
    /** The events of the workflow runs sent with them. */
    other: logs.map(({ event }) => event).filter((event) => event !== 'pull_request'),
  };
}

describe('the pull requests a telemetry run sends', () => {
  it('are those closed in the window, after its start and up to its end', () => {
    const { status, output, sent, other } = run({
      pages: {
        1: [
          [
            pull(5, '2026-12-10T10:30:01Z'),
            pull(4, UNTIL),
            pull(3, '2026-12-10T10:00:01Z', '2026-12-10T10:20:00Z'),
            pull(2, SINCE, '2026-12-10T10:10:00Z'),
            pull(1, '2026-12-09T00:00:00Z'),
          ],
        ],
      },
    });
    assert.equal(status, 0, output);
    assert.deepEqual(
      sent.map(({ event, pr }) => [event, pr]),
      [
        ['pull_request', 3],
        ['pull_request', 4],
      ],
    );
    assert.equal(sent[0].hours_to_merge, 1.25);
    assert.deepEqual(other, ['workflow_run', 'workflow_job']);
  });

  it('are read past a page of others updated since', () => {
    const { status, output, sent } = run({
      pages: { 1: [commented(100)], 2: [[pull(7, '2026-12-10T10:05:00Z')]] },
    });
    assert.equal(status, 0, output);
    assert.deepEqual(
      sent.map(({ pr }) => pr),
      [7],
    );
  });

  it('include one that moved to a page already read', () => {
    const moved = pull(7, '2026-12-10T10:05:00Z', '2026-12-10T10:31:00Z');
    const { status, output, sent } = run({
      pages: { 1: [commented(100), [moved, ...commented(100).slice(1)]], 2: [[]] },
    });
    assert.equal(status, 0, output);
    assert.deepEqual(
      sent.map(({ pr }) => pr),
      [7],
    );
  });

  it('are none of them when one cannot be read', () => {
    const closed = [pull(4, '2026-12-10T10:20:00Z'), pull(3, '2026-12-10T10:10:00Z')];
    const { status, output, sent, other } = run({ pages: { 1: [closed] }, failing: 4 });
    assert.equal(status, 1, output);
    assert.match(output, /HTTP 403/);
    assert.deepEqual(sent, []);
    assert.deepEqual(other, [], 'the workflow runs wait for the next run too');
  });

  it('leave out one too long to read, named in a warning, and send the rest', () => {
    const closed = [pull(4, '2026-12-10T10:20:00Z'), pull(3, '2026-12-10T10:10:00Z')];
    const { status, output, sent, other } = run({ pages: { 1: [closed] }, long: 4 });
    assert.equal(status, 0, output);
    assert.match(output, /^::warning::Not sent: #4 has more than 100/m);
    assert.deepEqual(
      sent.map(({ pr }) => pr),
      [3],
    );
    assert.deepEqual(other, ['workflow_run', 'workflow_job']);
  });

  it('are left out of a run that sends only workflow runs', () => {
    const { status, output, sent, other } = run(
      { pages: { 1: [[pull(4, '2026-12-10T10:20:00Z')]] } },
      'runs',
    );
    assert.equal(status, 0, output);
    assert.deepEqual(sent, []);
    assert.deepEqual(other, ['workflow_run', 'workflow_job']);
  });
});
