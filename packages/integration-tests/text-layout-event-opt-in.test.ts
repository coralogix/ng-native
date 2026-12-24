/**
 * React Native measures a paragraph's lines, and sends `topTextLayout`, only when the view has an
 * `onTextLayout` prop. A listener here is not a prop, so without the opt-in `(textLayout)` never
 * fires.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import type { Type } from '@angular/core';
import { cleanup, fireEvent, render, screen } from '@ng-native/testing';
import { compileSource } from './compile.ts';

const source = `
import { Component } from '@angular/core';
import { Text } from '../components/src/text.ts';
@Component({
  selector: 'x-paragraphs',
  imports: [Text],
  template: \`
    <text testID="listened" (textLayout)="lines.push($event.nativeEvent.lines.length)">One</text>
    <text testID="quiet">Two</text>
  \`,
})
export class Paragraphs {
  lines: number[] = [];
}
`;

type Paragraphs = { lines: number[] };

describe("a text's line layout, which native sends only on request", () => {
  afterEach(() => cleanup());

  it('is asked for by the text that listens, and reaches it', async () => {
    const file = path.join(import.meta.dirname, 'text-layout-event-opt-in.fixture.ts');
    const mod = await compileSource(source, file, file.replace(/\.ts$/, '.generated.ts'));
    const { instance } = await render(mod['Paragraphs'] as Type<Paragraphs>);

    assert.equal(screen.getByTestId('listened').props['onTextLayout'], true);
    assert.equal(screen.getByTestId('quiet').props['onTextLayout'], undefined);
    await fireEvent(screen.getByTestId('listened'), 'textLayout', { lines: [{}, {}] });
    assert.deepEqual(instance.lines, [2]);
  });
});
