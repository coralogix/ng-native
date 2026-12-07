/**
 * `scripts/report-scheduled-failure.mjs`: one issue per failing scheduled workflow, and a comment on
 * it after that.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

type Gh = (args: string[]) => string;
interface Options {
  title: string;
  run: string;
  body?: string;
  label?: string;
  quietHours?: number;
  gh: Gh;
  now?: () => number;
}

const script = new URL('../../scripts/report-scheduled-failure.mjs', import.meta.url);
const { reportFailure } = (await import(script.href)) as {
  reportFailure(options: Options): 'created' | 'commented' | 'quiet';
};

const TITLE = 'Scheduled run failed: Nightly tests';
const RUN = 'https://github.com/coralogix/ng-native/actions/runs/1';
const NOW = Date.parse('2026-12-07T12:00:00Z');

/** A `gh` that answers `issue list` with `issues`, and records every other call. */
function fakeGh(issues: unknown) {
  const calls: string[][] = [];
  const gh: Gh = (args) => {
    if (args[0] === 'issue' && args[1] === 'list') return JSON.stringify(issues);
    calls.push(args);
    return '';
  };
  return { gh, calls };
}

describe('a failing scheduled run', () => {
  it('opens an issue, labelled and linking the run, when none is open', () => {
    const { gh, calls } = fakeGh([]);
    assert.equal(reportFailure({ title: TITLE, run: RUN, body: 'It failed.', gh }), 'created');
    assert.equal(calls.length, 1);
    const [create] = calls;
    assert.deepEqual(create.slice(0, 2), ['issue', 'create']);
    assert.equal(create[create.indexOf('--title') + 1], TITLE);
    assert.equal(create[create.indexOf('--label') + 1], 'ci');
    assert.match(create[create.indexOf('--body') + 1], new RegExp(`It failed\\.\\n\\nRun: ${RUN}`));
  });

  it('comments on the open issue of that title instead of opening a second', () => {
    const { gh, calls } = fakeGh([
      {
        number: 7,
        title: 'Scheduled run failed: Nightly tests extra',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      { number: 9, title: TITLE, updatedAt: '2026-12-01T00:00:00Z' },
    ]);
    assert.equal(reportFailure({ title: TITLE, run: RUN, gh, now: () => NOW }), 'commented');
    assert.deepEqual(calls, [['issue', 'comment', '9', '--body', `Still failing: ${RUN}`]]);
  });

  it('opens its own issue when only a similar title is open', () => {
    const { gh, calls } = fakeGh([
      { number: 7, title: `${TITLE} (old)`, updatedAt: '2026-12-01T00:00:00Z' },
    ]);
    assert.equal(reportFailure({ title: TITLE, run: RUN, gh }), 'created');
    assert.equal(calls[0][1], 'create');
  });

  it('adds nothing to an issue touched within the quiet hours, and comments after them', () => {
    const recent = [{ number: 9, title: TITLE, updatedAt: '2026-12-07T11:30:00Z' }];
    const quiet = fakeGh(recent);
    const options = { title: TITLE, run: RUN, quietHours: 12, now: () => NOW };
    assert.equal(reportFailure({ ...options, gh: quiet.gh }), 'quiet');
    assert.deepEqual(quiet.calls, []);
    const older = fakeGh([{ ...recent[0], updatedAt: '2026-12-06T23:00:00Z' }]);
    assert.equal(reportFailure({ ...options, gh: older.gh }), 'commented');
  });
});

describe('a request that fails', () => {
  it('fails the report when the list cannot be read, and opens nothing', () => {
    const calls: string[][] = [];
    const gh: Gh = (args) => {
      calls.push(args);
      throw new Error('HTTP 502');
    };
    assert.throws(() => reportFailure({ title: TITLE, run: RUN, gh }), /502/);
    assert.equal(calls.length, 1);
  });

  it('fails the report when the list is truncated or not a list, and opens nothing', () => {
    for (const answer of ['', '[{"number":1', '{"message":"rate limited"}', 'null']) {
      // Valid JSON that is not a list says so, rather than failing on whatever it was read as.
      const expected =
        answer === '{"message":"rate limited"}' || answer === 'null' ? /not return a list/ : /JSON/;
      const calls: string[][] = [];
      const gh: Gh = (args) => {
        calls.push(args);
        return answer;
      };
      assert.throws(
        () => reportFailure({ title: TITLE, run: RUN, gh }),
        expected,
        `answer ${answer}`,
      );
      assert.equal(calls.length, 1, `answer ${answer}`);
    }
  });

  it('fails the report when the comment or the new issue cannot be filed', () => {
    for (const issues of [[], [{ number: 9, title: TITLE, updatedAt: '2026-12-01T00:00:00Z' }]]) {
      const gh: Gh = (args) => {
        if (args[1] === 'list') return JSON.stringify(issues);
        throw new Error('HTTP 403');
      };
      assert.throws(() => reportFailure({ title: TITLE, run: RUN, gh, now: () => NOW }), /403/);
    }
  });

  it('fails the report when there is no title or run to file', () => {
    const { gh } = fakeGh([]);
    assert.throws(() => reportFailure({ title: '', run: RUN, gh }), /title/);
    assert.throws(() => reportFailure({ title: TITLE, run: '', gh }), /run/);
  });
});
