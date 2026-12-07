import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { configDefaults } from 'vitest/config';

/*
 * Every test source in the repository is picked up by a runner, so one added where no glob reaches
 * (a subdirectory under `web`'s `src/*.test.ts`, a native test left out of its CMake list) fails
 * here instead of silently never running.
 *
 * A runner is whatever names files to run, and each kind is read from the file that holds the
 * names, not copied into this one: the `test` scripts of every `package.json` that go through
 * `scripts/node-test.mjs`, the `include`s of every `vitest.config`, the suites in
 * `scripts/coverage.mjs`, the `node-test.mjs` steps of `.github/workflows`, and the CMake files of
 * `packages/desktop/native`. Vitest's default `include` is Vitest's own.
 *
 * "Claimed by a runner config" counts as claimed, whether or not CI runs that config. The canary's
 * `macos` device project and the documentation's Playwright `e2e` are configured but not run in
 * CI, and this test does not tell them apart: it asks whether a file has a runner, not whether
 * the runner is scheduled. A file whose only runner was dropped from CI is a different question,
 * and the one that has to be answered by reading the workflows.
 */

const root = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Test-looking files that no runner is meant to run. One entry per reason, as a path prefix.
 * Anything else that shows up here is an orphan, to be fixed rather than listed.
 */
const NOT_TESTS: Record<string, string> = {
  // The generators copy these into a new app, where the app's own Vitest config runs them. Here
  // they import the app that does not exist until the template is rendered.
  'packages/nx/files/': 'generator template, rendered into a new app',
  'packages/schematics/files/': 'generator template, rendered into a new app',
};

/** What the test sources are: the files a runner could be expected to name. */
const TEST_SOURCE = /(?:\.test\.(?:ts|mjs)|\.device\.ts)$/;
/** The native doctest sources: every C++ or Objective-C++ file under a `tests` directory. */
const NATIVE_DIR = 'packages/desktop/native/';
const NATIVE_SOURCE = /^packages\/desktop\/native\/(?:.*\/)?(?:runtime-)?tests\/.*\.(?:cpp|mm)$/;

const posix = (file: string) => file.split(path.sep).join('/');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

/** Tracked and not-ignored files, so a build output or `node_modules` is never a test source. */
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  },
)
  .split('\0')
  .filter((file) => file && existsSync(path.join(root, file)));

/** `claims` maps a file to the runner that names it, for the message. */
const claims = new Map<string, string>();
/** How many files each kind of runner named, to catch a parser that has stopped finding any. */
const found: Record<string, number> = {};

function claim(kind: string, runner: string, cwd: string, patterns: string[]) {
  const base = path.join(root, cwd);
  for (const pattern of patterns) {
    const matches = globSync(pattern, {
      cwd: base,
      exclude: (name) => posix(name).split('/').includes('node_modules'),
    });
    for (const match of matches) {
      const file = posix(path.relative(root, path.join(base, match)));
      if (!claims.has(file)) claims.set(file, runner);
      found[kind] = (found[kind] ?? 0) + 1;
    }
  }
}

/** The quoted strings of a source text. */
const strings = (text: string) =>
  [...text.matchAll(/'([^'\n]*)'|"([^"\n]*)"/g)].map((match) => match[1] ?? match[2]);

/** A source text without its comments: only a block comment that starts a line counts, since a glob can hold a star and a slash. */
const uncommented = (text: string) =>
  text.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/(^|\s)\/\/.*$/gm, '$1');

/** The files named after `node-test.mjs`: not its flags, nor the loader a `--import` names. */
function nodeTestFiles(text: string) {
  const words = [...text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(
    (match) => match[1] ?? match[2] ?? match[3],
  );
  const named: string[] = [];
  for (let at = 0; at < words.length; at++) {
    if (words[at] === '--import') at++;
    else if (!words[at].startsWith('-')) named.push(words[at]);
  }
  return named;
}

/** The text of `name(...)`'s calls' arguments, parentheses balanced. */
function calls(text: string, name: string) {
  const found: { args: string; start: number; end: number }[] = [];
  for (const match of text.matchAll(new RegExp(`\\b${name}\\(`, 'g'))) {
    const start = match.index + match[0].length;
    let depth = 1;
    let end = start;
    while (depth && end < text.length) {
      if (text[end] === '(') depth++;
      else if (text[end] === ')') depth--;
      end++;
    }
    found.push({ args: text.slice(start, end - 1), start: match.index, end });
  }
  return found;
}

/** A source text without the `name: { ... }` object, braces balanced: `coverage.include` is not `test.include`. */
function withoutBlock(text: string, name: string) {
  const start = text.search(new RegExp(`\\b${name}:\\s*\\{`));
  if (start < 0) return text;
  let depth = 0;
  let end = text.indexOf('{', start);
  do {
    if (text[end] === '{') depth++;
    else if (text[end] === '}') depth--;
    end++;
  } while (depth && end < text.length);
  return withoutBlock(text.slice(0, start) + text.slice(end), name);
}

const packages = new Map<string, string>(); // name -> directory
for (const file of files.filter((file) => /(^|\/)package\.json$/.test(file))) {
  const { name, scripts } = JSON.parse(read(file)) as {
    name?: string;
    scripts?: Record<string, string>;
  };
  const dir = path.posix.dirname(file);
  if (name) packages.set(name, dir === '.' ? '' : dir);
  // `node-test.mjs` in a `test` script: a package's own, run by Nx.
  for (const [script, command] of Object.entries(scripts ?? {})) {
    if (script !== 'test' && !script.startsWith('test:')) continue;
    for (const segment of command.split(/&&|\|\||;/)) {
      const at = segment.indexOf('node-test.mjs');
      if (at < 0) continue;
      claim(
        'scripts',
        `${dir}/package.json "${script}"`,
        dir,
        nodeTestFiles(segment.slice(at + 13)),
      );
    }
  }
}

// Vitest: the `include` of each config. A device project's default is the one in
// `@ng-native/testing`, and a project with none is Vitest's own.
const defaultDevice = /include\s*=\s*(\[[^\]]*\])/.exec(
  read('packages/testing/src/device/vitest.ts'),
)?.[1];
assert.ok(
  defaultDevice,
  'packages/testing/src/device/vitest.ts no longer declares `include = [...]`.',
);
for (const config of files.filter((file) => /(^|\/)vitest\.config\.[cm]?ts$/.test(file))) {
  const dir = path.posix.dirname(config);
  let text = withoutBlock(uncommented(read(config)), 'coverage');
  const arrays = (source: string) =>
    [...source.matchAll(/\binclude:\s*(\[[^\]]*\]|[A-Za-z_]\w*)/g)].flatMap((match) => {
      const array = match[1].startsWith('[')
        ? match[1]
        : new RegExp(`(?:const|let)\\s+${match[1]}\\s*=\\s*(\\[[^\\]]*\\])`).exec(text)?.[1];
      return array ? strings(array) : [];
    });
  for (const call of calls(text, 'deviceTests').reverse()) {
    const include = arrays(call.args);
    claim(
      'vitest',
      `${config} deviceTests`,
      dir,
      include.length ? include : strings(defaultDevice),
    );
    text = text.slice(0, call.start) + text.slice(call.end);
  }
  const own = arrays(text);
  if (own.length) claim('vitest', `${config} include`, dir, own);
  else if (/\btest:|ngNative\(/.test(text))
    claim('vitest', `${config} default`, dir, configDefaults.include);
}

// `scripts/coverage.mjs`: each suite's `cwd` and the test files named in it.
{
  const suites = /const SUITES = \[([\s\S]*?)\n\];/.exec(read('scripts/coverage.mjs'))?.[1] ?? '';
  for (const chunk of suites.split(/\n {4}name: /).slice(1)) {
    const cwd = /cwd: '([^']+)'/.exec(chunk)?.[1];
    if (cwd)
      claim(
        'coverage',
        `scripts/coverage.mjs ${cwd}`,
        cwd,
        strings(chunk).filter((s) => /\.test\.[cm]?[jt]s$/.test(s)),
      );
  }
}

// Workflow steps that name files for `node-test.mjs`, from the root or from a package's directory.
for (const workflow of files.filter((file) => /^\.github\/workflows\/[^/]+\.yml$/.test(file))) {
  const steps = read(workflow)
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n')
    .split(/\n\s*- (?=\S)/);
  for (const step of steps) {
    const at = step.indexOf('node-test.mjs');
    if (at < 0) continue;
    // The rest of the line, and the folded lines under it up to the next key or step.
    const lines = step.slice(at + 13).split('\n');
    const tail = [lines[0]];
    for (const line of lines.slice(1)) {
      if (!line.trim() || /^\s*[\w-]+:(\s|$)/.test(line)) break;
      tail.push(line);
    }
    const filtered = /--filter\s+(\S+)\s+exec/.exec(step)?.[1];
    const cwd = filtered ? packages.get(filtered) : '';
    assert.notEqual(cwd, undefined, `${workflow}: no package named ${filtered}.`);
    claim('workflows', workflow, cwd!, nodeTestFiles(tail.join(' ')));
  }
}

// CMake: every file named, and every `file(GLOB)` pattern, relative to its own directory.
for (const cmake of files.filter(
  (file) => file.startsWith(NATIVE_DIR) && file.endsWith('CMakeLists.txt'),
)) {
  const dir = path.posix.dirname(cmake);
  const text = read(cmake).replace(/(?<!\\)#.*$/gm, '');
  assert.ok(!/file\(GLOB_RECURSE/.test(text), `${cmake}: GLOB_RECURSE is not read by this test.`);
  const named = [...text.matchAll(/[\w./-]+\.(?:cpp|mm)\b/g)].map((match) => match[0]);
  const globs = [
    ...text.matchAll(/file\(GLOB\s+\w+\s+(?:CONFIGURE_DEPENDS\s+)?([^)]+)\)/g),
  ].flatMap((match) => match[1].trim().split(/\s+/));
  claim('cmake', cmake, dir, [...named, ...globs]);
}

const allowed = (file: string) => Object.keys(NOT_TESTS).some((prefix) => file.startsWith(prefix));
const sources = files.filter((file) => TEST_SOURCE.test(file) || NATIVE_SOURCE.test(file));

describe('every test source has a runner', () => {
  it('reads files from each kind of runner', () => {
    for (const kind of ['scripts', 'vitest', 'coverage', 'workflows', 'cmake']) {
      assert.ok(found[kind], `No ${kind} runner named a file: has its format changed?`);
    }
  });

  it('claims every test source', () => {
    const orphans = sources.filter((file) => !claims.has(file) && !allowed(file));
    assert.deepEqual(
      orphans,
      [],
      `No runner names these test files, so none of them runs:\n  ${orphans.join('\n  ')}\n` +
        'Add each to a package `test` glob, a Vitest `include` or a CMake list, or, if it is not a ' +
        'test, to NOT_TESTS in test-runners.test.ts with the reason.',
    );
  });

  it('allows only what is still a test-looking file', () => {
    for (const [prefix, reason] of Object.entries(NOT_TESTS)) {
      assert.ok(reason);
      assert.ok(
        sources.some((file) => file.startsWith(prefix)),
        `${prefix} is in NOT_TESTS and matches no test source: remove it.`,
      );
    }
  });
});
