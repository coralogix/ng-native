import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { delimiter, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { classify } from './changes.mjs';

const camera = 'packages/desktop/native/appkit/tests/camera.test.mm';
const gtk = 'packages/desktop/native/gtk/tests/audio.test.cpp';
const article = 'apps/documentation/src/content/packages/desktop/packaging.md';
const example = 'examples/habits/README.md';
const script = fileURLToPath(new URL('./changes.mjs', import.meta.url));

function selected(files) {
  return Object.entries(classify(files))
    .filter(([, run]) => run)
    .map(([name]) => name);
}

test('public prose builds the site and internal prose only needs formatting', () => {
  assert.deepEqual(selected([article]), ['check-markdown', 'docs', 'docs-preview']);
  assert.deepEqual(selected([example]), ['docs', 'docs-preview']);
  assert.deepEqual(selected(['docs/ARCHITECTURE.md', '.claude/skills/work-issues/SKILL.md']), []);
  assert.deepEqual(selected(['.all-contributorsrc']), []);
  assert.deepEqual(selected(['packages/fabric/README.md', '.nx/version-plans/fix.md']), [
    'check-markdown',
  ]);
});

test('site prose alone is tested by the documentation suites that read it', () => {
  const lesson = 'apps/documentation/src/learn/lessons/first-screen/lesson.md';
  assert.deepEqual(selected([lesson]), ['check-markdown', 'docs', 'docs-preview']);
  // Neither `tests` nor `coverage` runs, so `verify` has to: the step that does is gated on
  // exactly the outputs this selects, and runs the documentation project's tests.
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  const workflow = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
  const step = /- name: Test the documentation prose\n\s+if: (.+)\n\s+run: (.+)\n/.exec(workflow);
  assert.ok(step, 'ci.yml has no step that tests the documentation prose');
  assert.equal(
    step[1],
    "needs.changes.outputs.workspace == 'false' && needs.changes.outputs.check-markdown == 'true'",
  );
  // The whole project, so a suite that starts reading prose is never left out.
  assert.equal(step[2], 'pnpm --filter documentation test');
});

test('docs site code needs Nx and the site build', () => {
  assert.deepEqual(selected(['apps/documentation/build/markdown.ts', article]), [
    'workspace',
    'check-markdown',
    'docs',
    'docs-preview',
  ]);
});

test('a package change alone builds the site on main and gets no preview', () => {
  const file = 'packages/fabric/src/runtime.ts';
  assert.ok(selected([file]).includes('docs'));
  assert.ok(!selected([file]).includes('docs-preview'));
  for (const other of [article, example, 'pnpm-lock.yaml', '.github/actions/setup/action.yml']) {
    assert.ok(selected([file, other]).includes('docs-preview'), other);
  }
});

test('integration tests can change product coverage without changing a published package', () => {
  assert.deepEqual(selected(['packages/integration-tests/sticky-settle-clock.ts']), [
    'workspace',
    'coverage',
  ]);
});

test('native desktop test-only changes select their own OS', () => {
  assert.deepEqual(selected([camera]), ['desktop-macos', 'desktop-device-macos']);
  assert.deepEqual(selected([gtk]), ['desktop-device-linux']);
  assert.deepEqual(selected([camera, gtk]), [
    'desktop-macos',
    'desktop-device-linux',
    'desktop-device-macos',
  ]);
  const shared = selected(['packages/desktop/native/core/src/safe-areas.cpp']);
  assert.ok(!shared.includes('native'));
  assert.ok(!shared.includes('device'));
  assert.ok(selected(['packages/desktop/app.plugin.cjs']).includes('native'));
  for (const name of [
    'desktop-core',
    'desktop-macos',
    'desktop-prebuilt-linux',
    'desktop-device-linux',
    'desktop-device-macos',
  ]) {
    assert.ok(shared.includes(name));
  }
});

test('runtime, registry, and setup changes keep their verification', () => {
  const runtime = selected(['packages/fabric/src/runtime.ts', article]);
  for (const name of ['workspace', 'coverage', 'published', 'docs', 'native', 'device']) {
    assert.ok(runtime.includes(name));
  }
  assert.ok(selected(['packages/components/fixtures/sample.md']).includes('published'));
  assert.ok(selected(['template-desktop/package.json']).includes('published'));
  assert.ok(selected(['scripts/verify-publish.mjs']).includes('published'));
  assert.ok(selected(['.github/actions/setup/action.yml']).includes('device'));
  assert.ok(selected(['.github/actions/ci-changes/changes.mjs']).includes('desktop-core'));
  assert.deepEqual(selected(['.github/workflows/device-tests.yml']), ['device']);
  assert.deepEqual(selected(['.github/workflows/native.yml']), ['native', 'native-ios']);
  assert.deepEqual(selected(['.github/workflows/docs.yml']), ['docs', 'docs-preview']);
  assert.deepEqual(selected(['.github/workflows/preview.yml']), ['published']);
  assert.equal(classify(['pnpm-lock.yaml'], false)['desktop-device-linux'], false);
  assert.equal(classify(['pnpm-lock.yaml'])['desktop-device-linux'], true);
});

const desktopDeviceTests = ['desktop-device-linux', 'desktop-device-macos'];
// What builds a host and nothing else: a change that only a host build can break.
const hostBuilds = ['desktop-core', 'desktop-macos', 'desktop-prebuilt-linux'];

test('a change to what the desktop examples bundle runs the desktop device tests, not the host builds', () => {
  for (const file of [
    'packages/components/src/view.ts',
    'packages/components/src/markdown.css',
    'packages/platform/src/adapter.ts',
    'packages/fabric/src/engine.ts',
    'packages/router/src/native-stack-outlet.ts',
    'packages/icons/src/ng-icon.ts',
    'packages/device/src/dialogs.ts',
    'packages/expo/src/haptics.ts',
    'packages/web/src/web-view.ts',
    'packages/metro/transformer.cjs',
    'packages/metro/macos/Platform.linux.js',
    'packages/metro/css/compile.cjs',
    'packages/tailwind/config.cjs',
    'packages/testing/src/device/macos-launcher.ts',
    'packages/testing/src/device/metro-server.ts',
    'packages/testing/src/device/pool.ts',
    'packages/testing/device/metro.cjs',
    'examples/notes/src/app/notes.ts',
    'examples/notes/metro.config.js',
    'examples/canary/src/app/home.html',
    'examples/canary/src/device-tests/row.device.ts',
    // Metro resolves `.ios` files for macOS and Linux, so an iOS file reaches them.
    'packages/components/src/switch.ios.ts',
  ]) {
    const jobs = selected([file]);
    for (const name of desktopDeviceTests) assert.ok(jobs.includes(name), `${file}: ${name}`);
    for (const name of hostBuilds) assert.ok(!jobs.includes(name), `${file}: ${name}`);
  }
});

test('what never reaches a desktop host or its device tests leaves them alone', () => {
  for (const file of [
    'packages/components/README.md',
    'packages/components/src/view.test.ts',
    'packages/testing/src/device/macos-launcher.node.test.ts',
    'packages/components/src/switch.android.ts',
    'packages/expo/ios/ExpoModule.swift',
    'packages/expo/android/build.gradle',
    // Neither example bundles web-compat.
    'packages/web-compat/src/document.ts',
    'packages/integration-tests/sticky-settle-clock.ts',
    'examples/canary/src/device-tests/phone/list.device.ts',
    'examples/canary/.maestro/ios/smoke/home.yaml',
    'examples/canary/src/bench/run.sh',
    'examples/habits/src/main.ts',
    'apps/documentation/src/content/packages/desktop/packaging.md',
  ]) {
    const jobs = selected([file]);
    for (const name of desktopDeviceTests) assert.ok(!jobs.includes(name), `${file}: ${name}`);
  }
});

test('a Node test file alone runs no mobile job, and a device test still does', () => {
  for (const file of [
    'examples/canary/src/app/browse/browse.test.ts',
    'packages/testing/src/device/native-build.node.test.ts',
    'packages/fabric/src/style/cascade.test.ts',
  ]) {
    const jobs = selected([file]);
    for (const name of ['native', 'native-ios', 'device']) {
      assert.ok(!jobs.includes(name), `${file} selected ${name}`);
    }
  }
  assert.ok(selected(['examples/canary/src/device-tests/phone/list.device.ts']).includes('device'));
  const mixed = selected([
    'examples/canary/src/app/browse/browse.test.ts',
    'examples/canary/src/app/browse/browse.ts',
  ]);
  assert.ok(mixed.includes('native') && mixed.includes('device'));
});

test('only what the Android smoke test covers skips the iOS one', () => {
  for (const file of [
    'packages/web-compat/src/document.ts',
    'packages/fabric/src/runtime.ts',
    'packages/metro/css/compile.cjs',
    'packages/testing/src/device/pool.ts',
    'examples/canary/src/app/home.css',
  ]) {
    assert.ok(selected([file]).includes('native'), file);
    assert.ok(!selected([file]).includes('native-ios'), file);
    assert.ok(
      selected([file, 'pnpm-lock.yaml']).includes('native-ios'),
      `${file} and the lockfile`,
    );
  }
  for (const file of [
    'packages/components/ios/NgNativeView.swift',
    'packages/components/package.json',
    'packages/components/src/menu.ios.ts',
    'packages/device/src/spawn-rules.ts',
    'packages/expo/src/native.ts',
    'packages/metro/app.plugin.cjs',
    'packages/metro/css/compile.ios.cjs',
    'packages/metro/transformer.cjs',
    'packages/testing/package.json',
    'examples/canary/.maestro/release/smoke.yaml',
    'examples/canary/app.json',
    'a-new-file.ts',
  ]) {
    assert.ok(selected([file]).includes('native-ios'), file);
  }
});

test("no file in the canary's iOS fingerprint skips the iOS smoke test", async () => {
  const canary = fileURLToPath(new URL('../../../examples/canary/', import.meta.url));
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const require = createRequire(join(canary, 'package.json'));
  const { createFingerprintAsync } = createRequire(require.resolve('expo/package.json'))(
    '@expo/fingerprint',
  );
  const { sources } = await createFingerprintAsync(canary, { platforms: ['ios'], silent: true });
  const native = sources
    .filter(({ type }) => type !== 'contents')
    .map(({ filePath }) => relative(root, resolve(canary, filePath)).replaceAll('\\', '/'));
  // Its own sources, so a fingerprint that stopped listing them does not pass for one that agrees.
  assert.ok(native.includes('packages/components/ios'), native.join('\n'));
  for (const file of native) {
    // A directory stands for what is in it, TypeScript among it.
    for (const changed of [file, `${file}/index.ts`]) {
      const jobs = selected([changed]);
      assert.ok(!jobs.includes('native') || jobs.includes('native-ios'), changed);
    }
  }
});

function inRepository(verify) {
  const cwd = mkdtempSync(join(tmpdir(), 'ci-changes-'));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const write = (path, text) => writeFileSync(join(cwd, path), text);
  const save = (file) => {
    write(file, 'changed\n');
    git('add', file);
    git('commit', '-qm', file);
    return git('rev-parse', 'HEAD');
  };
  const execute = (event, env) => {
    write('outputs', '');
    const result = spawnSync(process.execPath, [script], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: cwd + delimiter + process.env.PATH,
        GITHUB_OUTPUT: join(cwd, 'outputs'),
        GITHUB_EVENT_NAME: event,
        GITHUB_REF_NAME: 'main',
        GITHUB_REPOSITORY: 'test/repository',
        GITHUB_WORKFLOW_REF: 'test/repository/.github/workflows/native.yml@refs/heads/main',
        ...env,
      },
    });
    assert.equal(result.status, 0, result.stderr);
    return readFileSync(join(cwd, 'outputs'), 'utf8');
  };
  try {
    git('init', '-q', '-b', 'main');
    git('config', 'user.name', 'CI Test');
    git('config', 'user.email', 'ci@example.test');
    git('config', 'commit.gpgsign', 'false');
    verify({ git, save, write, execute, cwd });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('a docs push still selects mobile work from a cancelled earlier push', () => {
  inRepository(({ save, execute, cwd }) => {
    const lastGreen = save('README.md');
    const interrupted = save('tsconfig.base.json');
    save('CONTRIBUTING.md');
    writeFileSync(
      join(cwd, 'gh'),
      `#!/usr/bin/env node
const args = process.argv.slice(2);
for (const value of ['repos/test/repository/actions/workflows/native.yml/runs', 'event=push', 'status=success', 'branch=main']) {
  if (!args.includes(value)) process.exit(1);
}
if (process.env.GH_FAIL) process.exit(1);
console.log(JSON.stringify({workflow_runs: [{head_sha: process.env.LAST_GREEN}]}));
`,
      { mode: 0o755 },
    );
    const catchup = execute('push', { LAST_GREEN: lastGreen });
    assert.match(catchup, /native=true/);
    assert.match(catchup, new RegExp(`base=${lastGreen}`));
    assert.match(execute('push', { LAST_GREEN: interrupted }), /native=false/);
    assert.equal(execute('push', { GH_FAIL: '1' }), '');
    assert.equal(execute('push', { LAST_GREEN: '0'.repeat(40) }), '');
  });
});

test('a renamed input selects jobs for its deleted path and an unmatched head falls back', () => {
  inRepository(({ git, save, execute }) => {
    const base = save('tsconfig.base.json');
    git('switch', '-qc', 'pr');
    git('mv', 'tsconfig.base.json', 'README.md');
    git('commit', '-qm', 'Move to README');
    const pr = git('rev-parse', 'HEAD');
    git('switch', '-q', 'main');
    git('merge', '-q', '--no-ff', '-m', 'Merge PR for CI', 'pr');
    const outputs = execute('pull_request', { PR_HEAD: pr });
    assert.match(outputs, /published=true/);
    assert.match(outputs, /native=true/);
    assert.match(outputs, new RegExp(`base=${base}`));
    assert.equal(execute('pull_request', { PR_HEAD: base }), '');
  });
});
