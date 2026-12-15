/**
 * The list templates in a strictly checked template. A row template has no input to infer its row
 * type from, so a type parameter defaulted to `unknown` made `let-item` unknown, and the docs'
 * `{{ item.name }}` failed an app's type-check. This runs `ngc` as an app's type-check does.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { runNgc } from './run-ngc.ts';

// Under this package, so the modules resolve as they do from an app, and in its node_modules, so
// lint and the type-check running beside the tests never see it.
const cache = path.join(import.meta.dirname, 'node_modules/.cache');
mkdirSync(cache, { recursive: true });
const root = mkdtempSync(path.join(cache, 'list-template-types-'));
after(() => rmSync(root, { recursive: true, force: true }));

writeFileSync(
  path.join(root, 'tsconfig.json'),
  JSON.stringify({
    compilerOptions: {
      strict: true,
      target: 'es2022',
      module: 'preserve',
      moduleResolution: 'bundler',
      allowImportingTsExtensions: true,
      noEmit: true,
      skipLibCheck: true,
      lib: ['es2022', 'dom'],
    },
    files: ['page.ts'],
    // As `template/tsconfig.json` generates an app with.
    angularCompilerOptions: {
      strictTemplates: true,
      typeCheckHostBindings: false,
      strictDomEventTypes: false,
    },
  }),
);

/** Type-checks a page written over `template`, and answers ngc's errors, or '' for none. */
function check(imports: string, template: string): string {
  writeFileSync(
    path.join(root, 'page.ts'),
    `import { Component } from '@angular/core';
import { ${imports} } from '@ng-native/components';

interface Show { name: string }

@Component({
  selector: 'list-page',
  imports: [${imports}],
  template: \`${template}\`,
})
export class ListPage {
  protected readonly shows: Show[] = [{ name: 'a' }];
  protected readonly sections = [{ title: 'A', data: this.shows }];
}
`,
  );
  try {
    runNgc(['-p', path.join(root, 'tsconfig.json')], root);
    return '';
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: Buffer; stderr?: Buffer };
    return `${stdout ?? ''}${stderr ?? ''}` || String(error);
  }
}

describe('list templates in a strictly checked template, through ngc', () => {
  it('reads a section, its rows and what sits between them, as the docs write them', () => {
    assert.equal(
      check(
        'SectionEdgeSeparator, SectionFooter, SectionHeader, SectionItem, SectionList, SectionSeparator, Text',
        `<section-list [sections]="sections" [itemHeight]="40">
  <ng-template sectionHeader let-section><text>{{ section.title }}</text></ng-template>
  <ng-template sectionItem let-item><text>{{ item.name }}</text></ng-template>
  <ng-template sectionSeparator let-leading><text>{{ leading.name }}</text></ng-template>
  <ng-template sectionEdgeSeparator let-section="section"><text>{{ section.title }}</text></ng-template>
  <ng-template sectionFooter let-section><text>{{ section.title }}</text></ng-template>
</section-list>`,
      ),
      '',
    );
  });

  it('reads the rows either side of a virtual list separator', () => {
    assert.equal(
      check(
        'Text, VirtualList, VirtualListSeparator',
        `<virtual-list [items]="shows">
  <ng-template virtualListSeparator let-leading let-trailing="trailingItem">
    <text>{{ leading.name }} {{ trailing.name }}</text>
  </ng-template>
</virtual-list>`,
      ),
      '',
    );
  });
});
