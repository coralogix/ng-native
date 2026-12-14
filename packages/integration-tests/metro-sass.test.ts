/**
 * A component's Sass stylesheet: compiled with the app's `sass` before the CSS engine reads it, in
 * the component's own transform and in the stylesheet's hot update, with the partials it loads
 * named as read so an edit to one is seen.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { transformAngular, takeResourcesRead } = require('@ng-native/metro/angular-transform.cjs');

const SCSS = [
  "@use 'tokens' as t;",
  '// a line comment, which CSS has no syntax for',
  '@mixin boxed($width) { width: $width; }',
  '.card { color: t.$brand; @include boxed(40px); }',
].join('\n');

const component = (styleUrl: string) =>
  [
    "import { Component } from '@angular/core';",
    '@Component({',
    "  selector: 'x-card',",
    '  template: \'<view class="card"></view>\',',
    `  styleUrl: './${styleUrl}',`,
    '})',
    'export class Card {}',
  ].join('\n');

let dir: string;
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A project with a component whose stylesheet is `sheet`, and a `_tokens.scss` partial. */
function project(sheet: string, text: string): { file: string; sheet: string } {
  dir = mkdtempSync(path.join(realpathSync(tmpdir()), 'metro-sass-'));
  writeFileSync(path.join(dir, 'package.json'), '{ "name": "app" }');
  writeFileSync(path.join(dir, '_tokens.scss'), '$brand: #ff0000;\n');
  writeFileSync(path.join(dir, sheet), text);
  const file = path.join(dir, 'card.ts');
  writeFileSync(file, component(sheet));
  return { file, sheet: path.join(dir, sheet) };
}

const sheetOf = (code: string) => code.slice(code.indexOf('ɵnativeStyles'));

describe('a Sass styleUrl', () => {
  it('loads sass beside the stub document the testing runner installs', () => {
    // The suite registers the same animation globals as `@ng-native/testing`, stub included.
    assert.equal(typeof document, 'object');
    const { file } = project('card.scss', SCSS);
    assert.match(sheetOf(transformAngular(component('card.scss'), file).code), /rgb\(255, 0, 0\)/);
    assert.equal(typeof document, 'object', 'the stub is put back');
  });

  it('is compiled with sass before the CSS engine reads it', () => {
    const { file } = project('card.scss', SCSS);
    const { code } = transformAngular(component('card.scss'), file);
    const sheet = sheetOf(code);
    assert.match(sheet, /rgb\(255, 0, 0\)/, 'the variable from the partial');
    assert.match(sheet, /"width":40/, 'the mixin');
  });

  it('reads the indented syntax of a .sass file', () => {
    const { file } = project('card.sass', '@use "tokens"\n.card\n  color: tokens.$brand\n');
    const { code } = transformAngular(component('card.sass'), file);
    assert.match(sheetOf(code), /rgb\(255, 0, 0\)/);
  });

  it('names the partials it loaded as read, so an edit to one compiles the component again', () => {
    const { file, sheet } = project('card.scss', SCSS);
    transformAngular(component('card.scss'), file);
    const read = takeResourcesRead(file);
    assert.ok(read.includes(sheet), 'the stylesheet');
    assert.ok(read.includes(path.join(dir, '_tokens.scss')), 'the partial');
  });

  it('is compiled in the hot update the stylesheet carries for its component', () => {
    const { sheet } = project('card.scss', SCSS);
    const { code } = transformAngular(SCSS, sheet, { dev: true });
    assert.match(code, /rgb\(255, 0, 0\)/);
    assert.ok(takeResourcesRead(sheet).includes(path.join(dir, '_tokens.scss')), 'the partial');
  });

  it("loads a package's Sass from the app's node_modules, by name or as pkg:, as the Angular CLI does", () => {
    const { file } = project('card.scss', "@use 'theme/colors';\n@use 'pkg:theme' as t;\n");
    const modules = path.join(dir, 'node_modules');
    mkdirSync(path.join(modules, 'theme'), { recursive: true });
    symlinkSync(path.dirname(require.resolve('sass')), path.join(modules, 'sass'));
    writeFileSync(
      path.join(modules, 'theme', 'package.json'),
      '{ "name": "theme", "sass": "_index.scss" }',
    );
    writeFileSync(path.join(modules, 'theme', '_colors.scss'), '.card { color: #ff0000; }\n');
    writeFileSync(path.join(modules, 'theme', '_index.scss'), '.card { width: 40px; }\n');
    const { code } = transformAngular(component('card.scss'), file, { projectRoot: dir });
    assert.match(sheetOf(code), /rgb\(255, 0, 0\)/, 'by name');
    assert.match(sheetOf(code), /"width":40/, 'as pkg:');
  });

  it('fails the build naming sass when the app has not installed it', () => {
    // In a process of its own: pnpm puts its store's hoisted packages, sass among them, on
    // NODE_PATH, which Node reads once as it starts and searches after the project's own.
    const { file } = project('card.scss', SCSS);
    const run = `const { transformAngular } = require('@ng-native/metro/angular-transform.cjs');
      try { transformAngular(${JSON.stringify(component('card.scss'))}, ${JSON.stringify(file)},
        { projectRoot: ${JSON.stringify(dir)} }); } catch (error) { console.log(error.message); }`;
    const output = execFileSync(process.execPath, ['-e', run], {
      env: { ...process.env, NODE_PATH: '' },
      encoding: 'utf8',
    });
    assert.match(output, /card\.scss: a Sass stylesheet needs the sass package/);
  });
});
