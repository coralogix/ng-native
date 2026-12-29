/**
 * Moves the `@ng-native/*` packages every `package.json` in the workspace lists to this release.
 *
 * `nx migrate` and `ng update` move the root `package.json`'s, through the package group, and no
 * others. An app's own `package.json` lists the same packages: Expo links the native modules it
 * names, and with package-manager workspaces it is what they are installed from. A plain Expo app
 * has only the one, which `ng-native-migrate` moves through this too.
 *
 * A range keeps its `^` or `~`. Anything that is not a version, such as `workspace:*` or `file:`,
 * stays, and so do peer ranges, which say what a library accepts rather than what it installs.
 *
 * In a `package.json` that lists an `@ng-native/*` package, an exact `react`, `react-dom` or
 * `react-native` on an older patch of the minor a new app is given moves to the patch a new app gets
 * (`native-app.cjs`), so `npx expo install --check` agrees with the Expo SDK the app resolves. It
 * does so only when the same `package.json` has an `expo` on a new app's Expo SDK, a range that
 * overlaps a new app's or a version of the same minor: an older Expo SDK expects the React Native
 * the app already has. When `react-native` moves, an `expo`
 * range that allows an older Expo than a new app's is raised to it, since that Expo's bundled
 * modules still list the old React Native. An override of the old version (npm's `overrides`,
 * `pnpm.overrides`, Yarn's `resolutions`) moves with it, and an override of any other version keeps
 * the package where it is. Another minor is another Expo SDK, which `npx expo install --fix` moves,
 * and a newer patch is never moved back.
 */
const path = require('node:path');
const semver = require('semver');
const { files } = require('./host.cjs');
const { dependencies: newApp } = require('./native-app.cjs');
const { version } = require('./package.json');

/**
 * The exact versions a new app is given that a patch release can move, such as `react-native`, and
 * `react-dom`, which goes with `react`.
 */
const PINNED = Object.entries({ ...newApp, 'react-dom': newApp['react'] }).filter(
  ([name, range]) => !name.startsWith('@ng-native/') && semver.valid(range) !== null,
);

/** The override fields of `manifest` that it has: npm's, pnpm's and Yarn's. */
const overridesIn = (manifest) =>
  [manifest.overrides, manifest.pnpm?.overrides, manifest.resolutions].filter(
    (overrides) => overrides && typeof overrides === 'object',
  );

/**
 * `manifest`'s `dependencies` with each pinned package on an older patch of its new-app minor moved
 * to the new-app version, with any override of the old version, and the names it moved.
 *
 * @param {Record<string, any>} manifest
 * @param {Record<string, string> | undefined} dependencies
 * @returns {string[]}
 */
function movePinned(manifest, dependencies) {
  if (!dependencies) return [];
  const names = [];
  for (const [name, pin] of PINNED) {
    const current = dependencies[name];
    const overrides = overridesIn(manifest).filter((overrides) => name in overrides);
    if (
      semver.valid(current) &&
      semver.major(current) === semver.major(pin) &&
      semver.minor(current) === semver.minor(pin) &&
      semver.lt(current, pin) &&
      overrides.every((overrides) => overrides[name] === current)
    ) {
      dependencies[name] = pin;
      for (const each of overrides) each[name] = pin;
      names.push(name);
    }
  }
  return names;
}

/**
 * `range` raised to start at the version `floor` starts at when it allows an older one, keeping its
 * `^` or `~`, or unchanged.
 *
 * @param {string} range
 * @param {string} floor
 */
function raised(range, floor) {
  const [, prefix = '', exact = ''] = /^([~^]?)(.*)$/.exec(range) ?? [];
  const lowest = semver.minVersion(floor);
  if (!semver.valid(exact) || !lowest || semver.gte(exact, lowest)) return range;
  return prefix + lowest.version;
}

/** @param {Record<string, string> | undefined} dependencies */
function moved(dependencies) {
  if (!dependencies) return dependencies;
  return Object.fromEntries(
    Object.entries(dependencies).map(([name, range]) => {
      // An exact version, or one behind a `^` or `~`, with any prerelease or build suffix SemVer
      // allows. A compound range, a tag or a link is not a version to move.
      const [, prefix = '', exact = ''] = /^([~^]?)(.*)$/.exec(range) ?? [];
      const moves = name.startsWith('@ng-native/') && semver.valid(exact) !== null;
      return [name, moves ? prefix + version : range];
    }),
  );
}

const FIELDS = ['dependencies', 'devDependencies'];

/**
 * Whether an `expo` range is on the Expo SDK a new app's is: it overlaps it, or starts on the same
 * minor, as an exact `58.1.0` below a new app's `~58.1.2` does.
 *
 * @param {string} range
 * @param {string} newAppRange
 */
function sameSdk(range, newAppRange) {
  if (semver.intersects(range, newAppRange)) return true;
  const [lowest, wanted] = [semver.minVersion(range), semver.minVersion(newAppRange)];
  return !!lowest && !!wanted && lowest.major === wanted.major && lowest.minor === wanted.minor;
}

/**
 * Moves the pinned packages in an Angular Native project's `manifest` (one that lists an
 * `@ng-native/*` package), and returns the note to rebuild its `ios/` folder when `react-native`
 * moved in an app that has one.
 *
 * @param {import('./host.cjs').Host} host
 * @param {string} file the manifest's path
 * @param {Record<string, any>} manifest
 * @returns {string | null}
 */
function movePinnedIn(host, file, manifest) {
  const ngNative = FIELDS.some((field) =>
    Object.keys(manifest[field] ?? {}).some((name) => name.startsWith('@ng-native/')),
  );
  const expo = FIELDS.map((field) => manifest[field]?.expo).find(Boolean);
  if (!ngNative || !semver.validRange(expo) || !sameSdk(expo, newApp['expo'])) return null;
  const pinned = FIELDS.flatMap((field) => movePinned(manifest, manifest[field]));
  if (pinned.includes('react-native')) {
    for (const field of FIELDS) {
      if (manifest[field]?.expo)
        manifest[field].expo = raised(manifest[field].expo, newApp['expo']);
    }
  }
  const dir = path.posix.dirname(file);
  const ios = dir === '.' ? 'ios/Podfile' : `${dir}/ios/Podfile`;
  if (!pinned.includes('react-native') || host.read(ios) === null) return null;
  const where = dir === '.' ? '' : ` in ${dir}`;
  return (
    `Run npx expo prebuild -p ios --clean${where}, so its ios/ folder is made again for ` +
    `react-native ${newApp['react-native']}.`
  );
}

/** A `package.json`'s contents, or null for one that is not JSON, such as a generator's template. */
function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * `manifest` written the way `original` was: its indentation (tabs, or however many spaces), its
 * line endings, and a final newline only if it had one.
 */
function formatted(manifest, original) {
  const indent = /^[ \t]+(?=")/m.exec(original)?.[0] ?? '  ';
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const text = JSON.stringify(manifest, null, indent).replace(/\n/g, newline);
  return /\r?\n$/.test(original) ? text + newline : text;
}

/** The package manager whose lockfile the workspace has. */
function packageManager(host) {
  const lockfiles = {
    'pnpm-lock.yaml': 'pnpm',
    'yarn.lock': 'yarn',
    'bun.lock': 'bun',
    'bun.lockb': 'bun',
  };
  return Object.entries(lockfiles).find(([file]) => host.read(file) !== null)?.[1] ?? 'npm';
}

/**
 * @param {import('./host.cjs').Host} host
 * @returns {string[]} the install to run, when a version moved
 */
function syncAppVersions(host) {
  let changed = false;
  /** @type {string[]} */
  const rebuilds = [];
  for (const file of files(host)) {
    if (file !== 'package.json' && !file.endsWith('/package.json')) continue;
    const manifest = parsed(host.read(file) ?? '');
    if (!manifest) continue;
    const before = JSON.stringify(manifest);
    const rebuild = movePinnedIn(host, file, manifest);
    for (const field of FIELDS) {
      if (manifest[field]) manifest[field] = moved(manifest[field]);
    }
    if (rebuild) rebuilds.push(rebuild);
    if (JSON.stringify(manifest) === before) continue;
    host.write(file, formatted(manifest, host.read(file) ?? ''));
    changed = true;
  }
  if (!changed) return [];
  return [
    `Run ${packageManager(host)} install to install the versions the projects now list.`,
    ...rebuilds,
  ];
}

module.exports = { syncAppVersions, formatted };
