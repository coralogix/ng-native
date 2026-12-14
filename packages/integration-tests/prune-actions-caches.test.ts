/**
 * `scripts/prune-actions-caches.mjs`: which Actions caches nothing can restore any more.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';

interface Cache {
  id: number;
  key: string;
  ref: string;
  created_at: string;
  size_in_bytes: number;
}

const script = new URL('../../scripts/prune-actions-caches.mjs', import.meta.url);
const { staleCaches } = (await import(script.href)) as {
  staleCaches(caches: Cache[], openPulls: number[], branches?: string[]): Cache[];
};

const sha = (letter: string) => letter.repeat(40);
let id = 0;
const cache = (key: string, created: string, ref = 'refs/heads/main'): Cache => ({
  id: ++id,
  key,
  ref,
  created_at: created,
  size_in_bytes: 1,
});
const keys = (caches: Cache[]) => caches.map((entry) => entry.key).sort();

describe('the entries of main that a newer one replaced', () => {
  it('are the older ccache entries, whatever order they are listed in', () => {
    const old = cache('ccache-ios-abc-2026-12-03T10:23:15.405Z', '2026-12-03T10:23:15Z');
    const fresh = cache('ccache-ios-abc-2026-12-03T10:29:24.154Z', '2026-12-03T10:29:24Z');
    assert.deepEqual(keys(staleCaches([old, fresh], [])), [old.key]);
    assert.deepEqual(keys(staleCaches([fresh, old], [])), [old.key]);
  });

  it('are the older CodeQL trap caches of a language, and each language keeps its own', () => {
    const older = cache(`codeql-trap-1-2.27.6-cpp-${sha('a')}`, '2026-12-03T00:00:00Z');
    const newer = cache(`codeql-trap-1-2.27.6-cpp-${sha('b')}`, '2026-12-04T00:00:00Z');
    const js = cache(`codeql-trap-1-2.27.6-javascript-${sha('a')}`, '2026-12-03T00:00:00Z');
    assert.deepEqual(keys(staleCaches([older, newer, js], [])), [older.key]);
  });

  it('are the older desktop-linux builds of an architecture, whatever the pin hash, and each architecture keeps its own', () => {
    const hash = (letter: string) => letter.repeat(64);
    const old = cache(`desktop-linux-x86_64-${hash('a')}-100`, '2026-12-07T13:00:00Z');
    const newer = cache(`desktop-linux-x86_64-${hash('a')}-200`, '2026-12-07T15:00:00Z');
    const newest = cache(`desktop-linux-x86_64-${hash('b')}-300`, '2026-12-07T16:00:00Z');
    const arm = cache(`desktop-linux-aarch64-${hash('a')}-100`, '2026-12-07T13:00:00Z');
    assert.deepEqual(keys(staleCaches([newest, old, arm, newer], [])), [old.key, newer.key].sort());
  });

  it('are the older ccache entries of a job whatever the pin hash, as its restore key stops before it', () => {
    const hash = (letter: string) => letter.repeat(64);
    const old = cache(
      `ccache-desktop-host-macOS-ARM64-${hash('a')}-2026-12-08T04:30:00.000Z`,
      '2026-12-08T04:30:00Z',
    );
    const fresh = cache(
      `ccache-desktop-host-macOS-ARM64-${hash('b')}-2026-12-14T04:30:00.000Z`,
      '2026-12-14T04:30:00Z',
    );
    const linux = cache(
      `ccache-desktop-core-Linux-X64-${hash('a')}-2026-12-08T04:30:00.000Z`,
      '2026-12-08T04:30:00Z',
    );
    assert.deepEqual(keys(staleCaches([fresh, linux, old], [])), [old.key]);
  });

  it('are not a ccache whose key has no 64-character pin hash: each such key is a family of its own', () => {
    const one = cache('ccache-ios-aaa-2026-12-03T10:23:15.405Z', '2026-12-03T10:23:15Z');
    const two = cache('ccache-ios-bbb-2026-12-03T10:29:24.154Z', '2026-12-03T10:29:24Z');
    assert.deepEqual(staleCaches([one, two], []), []);
  });

  it('never include a key that ends in a SHA but is not one of those families', () => {
    const first = cache(`device-test-build-ARM64-ios-${sha('a')}`, '2026-12-03T00:00:00Z');
    const second = cache(`device-test-build-ARM64-ios-${sha('b')}`, '2026-12-04T00:00:00Z');
    assert.deepEqual(staleCaches([first, second], []), []);
  });
});

describe('the entries of a pull request', () => {
  it('go once it is closed, and stay while it is open', () => {
    const closed = cache('canary-app-macOS-x', '2026-12-03T00:00:00Z', 'refs/pull/2090/merge');
    const open = cache('canary-app-macOS-y', '2026-12-03T00:00:00Z', 'refs/pull/2070/merge');
    assert.deepEqual(staleCaches([closed, open], [2070]), [closed]);
  });

  it('do not count as the newest of a main family', () => {
    const onMain = cache('ccache-ios-abc-2026-12-03T10:23:15.405Z', '2026-12-03T10:23:15Z');
    const onPull = cache(
      'ccache-ios-abc-2026-12-05T10:23:15.405Z',
      '2026-12-05T10:23:15Z',
      'refs/pull/7/merge',
    );
    assert.deepEqual(staleCaches([onMain, onPull], [7]), []);
  });
});

describe('the entries of a branch other than main', () => {
  it('go once the branch is deleted, and stay while it exists', () => {
    const gone = cache(
      'desktop-linux-x86_64-x',
      '2026-12-08T00:00:00Z',
      'refs/heads/ci-macos-device-tests',
    );
    const kept = cache('desktop-linux-x86_64-y', '2026-12-08T00:00:00Z', 'refs/heads/release/0.4');
    assert.deepEqual(staleCaches([gone, kept], [], ['main', 'release/0.4']), [gone]);
  });

  it('stay when the branches were not listed', () => {
    const entry = cache(
      'desktop-linux-x86_64-x',
      '2026-12-08T00:00:00Z',
      'refs/heads/ci-macos-device-tests',
    );
    assert.deepEqual(staleCaches([entry], []), []);
  });
});

describe('every ccache the workflows save', () => {
  // The prune counts ccache entries that differ only in their pin hash as one family, which holds
  // only while each restore key stops before the hash: a newer entry of other pins is then what
  // every restore picks.
  it('restores by its key without the pin hash', () => {
    const files = [
      ...readdirSync(new URL('../../.github/workflows/', import.meta.url)).map(
        (file) => new URL(`../../.github/workflows/${file}`, import.meta.url),
      ),
      ...readdirSync(new URL('../../.github/actions/', import.meta.url)).map(
        (dir) => new URL(`../../.github/actions/${dir}/action.yml`, import.meta.url),
      ),
    ];
    let found = 0;
    for (const file of files) {
      let lines: string[];
      try {
        lines = readFileSync(file, 'utf8').split('\n');
      } catch {
        continue;
      }
      lines.forEach((line, at) => {
        if (!/uses: hendrikmuhs\/ccache-action@/.test(line)) return;
        found++;
        // The step's own lines: those more indented than the `- ` that starts it, which is on
        // this line or on an `- if:` above it.
        const indent =
          line.length - line.trimStart().length - (line.trimStart().startsWith('- ') ? 0 : 2);
        const step: string[] = [];
        for (let next = at + 1; next < lines.length; next++) {
          const text = lines[next]!;
          if (text.trim() && text.length - text.trimStart().length <= indent) break;
          step.push(text.trim());
        }
        const key = step.find((text) => text.startsWith('key: '));
        const prefix = /^key: (.+?)-\$\{\{ hashFiles\(/.exec(key ?? '')?.[1];
        assert.ok(
          prefix,
          `${file.pathname}:${at + 1}: a ccache key that does not end in its pin hash`,
        );
        const restore = step.findIndex((text) => text.startsWith('restore-keys:'));
        assert.notEqual(restore, -1, `${file.pathname}:${at + 1}: no restore-keys`);
        const inline = step[restore]!.replace(/^restore-keys:\s*\|?\s*/, '');
        const prefixes = inline
          ? [inline]
          : step
              .slice(restore + 1)
              .filter(
                (text, i, all) =>
                  !all.slice(0, i + 1).some((t) => /^[a-z-]+:/.test(t) || t.startsWith('#')),
              );
        assert.ok(
          prefixes.includes(prefix!),
          `${file.pathname}:${at + 1}: no restore key ${prefix}`,
        );
      });
    }
    assert.ok(found >= 5, `found ${found} ccaches`);
  });
});
