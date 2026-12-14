/**
 * A component's `.scss` or `.sass` stylesheet as the CSS the engine compiles, through the `sass`
 * the app installed, as the Angular CLI compiles one.
 */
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
  // A package's Sass by its name, as the Angular CLI finds it, and by a `pkg:` URL.
  const result = sass.compileString(text, {
    syntax: file.endsWith('.sass') ? 'indented' : 'scss',
    url: pathToFileURL(file),
    loadPaths: [path.join(root, 'node_modules')],
    importers: [new sass.NodePackageImporter(root)],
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
  try {
    return require(resolved);
  } finally {
    if (document) Object.defineProperty(globalThis, 'document', document);
  }
}

module.exports = { stylesheetCss };
