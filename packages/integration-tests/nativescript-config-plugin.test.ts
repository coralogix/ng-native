/**
 * `@ng-native/nativescript`'s config plugin, on Android, where `@nativescript/react-native` 9.1.2
 * cannot build or run a minified release on Expo SDK 58: its metadata filtering adds keep rules to
 * a list Android Gradle Plugin 9 makes immutable, and it ships no keep rules for its own runtime, so
 * R8 renames the classes its native code finds by name and the app aborts at launch. Its release
 * bindings task bundles with React Native's CLI, which an Expo app does not have.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

type Property = { type: string; key?: string; value?: string };

const require = createRequire(import.meta.url);
const { releaseProperties } = require('@ng-native/nativescript/app.plugin.cjs') as {
  releaseProperties: (properties: Property[]) => Property[];
};

const value = (properties: Property[], key: string) =>
  properties.filter((entry) => entry.type === 'property' && entry.key === key).map((e) => e.value);

describe("the config plugin's gradle.properties", () => {
  it('turns R8 off in release builds, over the true expo prebuild writes', () => {
    const properties = releaseProperties([
      { type: 'comment', value: ' Enable R8 in release builds' },
      { type: 'property', key: 'android.enableMinifyInReleaseBuilds', value: 'true' },
    ]);
    assert.deepEqual(value(properties, 'android.enableMinifyInReleaseBuilds'), ['false']);
  });

  it("skips NativeScript's release bindings, which need React Native's CLI", () => {
    assert.deepEqual(value(releaseProperties([]), 'nsSkipStaticBindings'), ['true']);
  });

  it("leaves NativeScript's metadata filtering to NativeScript", () => {
    assert.deepEqual(value(releaseProperties([]), 'nsFilterMetadata'), []);
  });

  it('adds nothing run again', () => {
    const once = releaseProperties([
      { type: 'property', key: 'android.enableMinifyInReleaseBuilds', value: 'true' },
    ]);
    assert.deepEqual(releaseProperties(structuredClone(once)), once);
  });
});

describe('the config plugin', () => {
  type Config = { name: string; _internal?: { projectRoot: string }; [key: string]: unknown };
  type Plugin = (config: Config, options?: object) => Config;
  const withNativeScript = require('@ng-native/nativescript/app.plugin.cjs') as Plugin;

  /**
   * An app whose `@nativescript/react-native` plugin and `withGradleProperties` stand in for the
   * real ones, recording what they were given.
   */
  function app(check: (projectRoot: string) => void) {
    const projectRoot = mkdtempSync(path.join(tmpdir(), 'nativescript-plugin-'));
    try {
      const write = (file: string, source: string) => {
        mkdirSync(path.dirname(path.join(projectRoot, file)), { recursive: true });
        writeFileSync(path.join(projectRoot, file), source);
      };
      write(
        'node_modules/@nativescript/react-native/app.plugin.js',
        'module.exports = (config, options) => ({ ...config, nativescript: options });',
      );
      write(
        'node_modules/expo/config-plugins.js',
        'exports.withGradleProperties = (config, mod) => ({ ...config, gradleProperties: mod });',
      );
      check(projectRoot);
    } finally {
      rmSync(projectRoot, { recursive: true, force: true });
    }
  }

  it("runs NativeScript's own plugin with its options, and without the Babel config it writes", () =>
    app((projectRoot) => {
      const config = withNativeScript(
        { name: 'app', _internal: { projectRoot } },
        { metadata: { includePods: ['SomeObjCSDK'] } },
      );
      assert.deepEqual(config['nativescript'], {
        metadata: { includePods: ['SomeObjCSDK'] },
        babelPlugin: false,
      });
    }));

  it('sets the release lines in the gradle.properties NativeScript left', () =>
    app((projectRoot) => {
      const config = withNativeScript({ name: 'app', _internal: { projectRoot } });
      const mod = config['gradleProperties'] as (gradle: { modResults: Property[] }) => {
        modResults: Property[];
      };
      const { modResults } = mod({
        modResults: [
          { type: 'property', key: 'android.enableMinifyInReleaseBuilds', value: 'true' },
        ],
      });
      assert.deepEqual(value(modResults, 'android.enableMinifyInReleaseBuilds'), ['false']);
      assert.deepEqual(value(modResults, 'nsSkipStaticBindings'), ['true']);
    }));

  it('says how to install @nativescript/react-native when the app has not got it', () => {
    const projectRoot = mkdtempSync(path.join(tmpdir(), 'nativescript-plugin-'));
    try {
      // In a child without NODE_PATH: pnpm's script runner points it at the workspace's hoisted
      // packages, where the real @nativescript/react-native is found and nothing throws.
      const { stderr } = spawnSync(
        process.execPath,
        [
          '-e',
          'require(process.argv[1])({ name: "app", _internal: { projectRoot: process.argv[2] } })',
          require.resolve('@ng-native/nativescript/app.plugin.cjs'),
          projectRoot,
        ],
        { encoding: 'utf8', env: { ...process.env, NODE_PATH: '' } },
      );
      assert.match(
        stderr,
        /needs @nativescript\/react-native\. Install it with "npx expo install @nativescript\/react-native react-native-worklets"/,
      );
    } finally {
      rmSync(projectRoot, { recursive: true, force: true });
    }
  });
});
