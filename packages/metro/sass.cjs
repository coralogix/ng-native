/**
 * A component's `.scss` or `.sass` stylesheet as the CSS the engine compiles, through the `sass`
 * the app installed, as the Angular CLI compiles one.
 */
const { readFileSync, statSync } = require('node:fs');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

const IS_SASS = /\.(scss|sass)$/;

/**
 * The CSS of the stylesheet at `file`, whose text is `text`: unchanged for a plain `.css`, and for
 * Sass compiled with the `sass` installed in `root`. `noteRead` is given each other file the
 * compile loaded, a partial named by `@use` or `@import`, so an edit to one compiles the
 * component again.
 */
function stylesheetCss(file, text, root, noteRead) {
  if (!IS_SASS.test(file)) return text;
  const sass = sassIn(root, file);
  const files = fileImporter(file, root);
  const result = sass.compileString(text, {
    syntax: file.endsWith('.sass') ? 'indented' : 'scss',
    url: pathToFileURL(file),
    importer: files,
    // A package's Sass by its name, as the Angular CLI finds it, and by a `pkg:` URL.
    importers: [files, new sass.NodePackageImporter(root)],
  });
  for (const url of result.loadedUrls) {
    if (url.protocol !== 'file:') continue;
    const loaded = fileURLToPath(url);
    if (loaded !== file) noteRead(loaded);
  }
  return result.css;
}

/** The `sass` package of the project at `root`. */
function sassIn(root, file) {
  let resolved;
  try {
    resolved = require.resolve('sass', { paths: [root] });
  } catch {
    // Read as CSS, Sass fails the build on its syntax or drops its rules under a warning.
    throw new Error(
      `${file}: a Sass stylesheet needs the sass package. Install it in the app ` +
        '(npm install --save-dev sass), or write the stylesheet as .css.',
    );
  }
  // Sass's compiled Dart takes a global `document` for a browser's as it loads, and
  // `@ng-native/testing` puts a stub one there for `@angular/core`'s animations: loaded without it.
  const document = Object.getOwnPropertyDescriptor(globalThis, 'document');
  if (document) Reflect.deleteProperty(globalThis, 'document');
  let sass;
  try {
    sass = require(resolved);
  } finally {
    if (document) Object.defineProperty(globalThis, 'document', document);
  }
  if (typeof sass.NodePackageImporter !== 'function') {
    throw new Error(`${file}: a Sass stylesheet needs sass 1.71 or later. Update it in the app.`);
  }
  return sass;
}

/**
 * The files a compile of `entry` loads: a relative URL beside the file naming it, and a bare one in
 * each `node_modules` from `root` up, so a workspace's hoisted packages are found as Node finds
 * them. A loaded file's relative `url()`s are rebased to `entry`'s folder, as the Angular CLI
 * rebases them, since the engine resolves them from the stylesheet.
 */
function fileImporter(entry, root) {
  const modules = [];
  for (let dir = root; ; dir = path.dirname(dir)) {
    modules.push(path.join(dir, 'node_modules'));
    if (path.dirname(dir) === dir) break;
  }
  return {
    canonicalize(url) {
      if (url.startsWith('file:')) return find(fileURLToPath(url));
      if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return null;
      for (const dir of modules) {
        const found = find(path.join(dir, url));
        if (found) return found;
      }
      return null;
    },
    load(canonical) {
      const at = fileURLToPath(canonical);
      const text = readFileSync(at, 'utf8');
      return {
        contents: rebased(text, path.dirname(at), path.dirname(entry)),
        syntax: at.endsWith('.sass') ? 'indented' : at.endsWith('.css') ? 'css' : 'scss',
      };
    },
  };
}

/** The file Sass loads for `at`: itself, its partial, with an extension, or its folder's index. */
function find(at) {
  const dir = path.dirname(at);
  const name = path.basename(at);
  const names = /\.(scss|sass|css)$/.test(name)
    ? [`_${name}`, name].map((n) => path.join(dir, n))
    : ['scss', 'sass', 'css'].flatMap((ext) => [
        path.join(dir, `_${name}.${ext}`),
        path.join(dir, `${name}.${ext}`),
      ]);
  const index = ['scss', 'sass', 'css'].flatMap((ext) => [
    path.join(at, `_index.${ext}`),
    path.join(at, `index.${ext}`),
  ]);
  const found = [...names, ...index].find((at) =>
    statSync(at, { throwIfNoEntry: false })?.isFile(),
  );
  return found ? pathToFileURL(found) : null;
}

/** `text` with each relative `url()` written from `to` instead of from `from`. */
function rebased(text, from, to) {
  if (from === to) return text;
  return text.replace(/url\(\s*(['"]?)([^'")\s]+)\1\s*\)/g, (whole, quote, url) => {
    // Absolute, with a scheme, a fragment, a variable (`$x`, `ns.$x`) or Sass interpolation: not
    // a path beside the file.
    if (/^([a-z][a-z0-9+.-]*:|\/|#|\$|\w[\w-]*\.\$)/i.test(url) || url.includes('#{')) return whole;
    let moved = path.relative(to, path.join(from, url)).split(path.sep).join('/');
    if (!moved.startsWith('.')) moved = `./${moved}`;
    return `url(${quote}${moved}${quote})`;
  });
}

module.exports = { stylesheetCss };
