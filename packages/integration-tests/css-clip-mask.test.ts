/**
 * `clip-path` and `mask` in an app's own sheet, which the macOS desktop host draws as the view's
 * layer mask: `experimental_clipPath` for a basic shape, and `experimental_maskImage` with its
 * size, position and repeat for gradient layers, in the forms `experimental_backgroundImage` and
 * its placing take. iOS and Android draw neither, so a sheet built for them refuses both.
 * `css-oracle.test.ts` holds what is kept against what Chrome computes.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRequire } from 'node:module';
import { Engine, type StyleSheet } from '@ng-native/fabric';
import { createFakeFabric, type FakeFabricNode } from '@ng-native/testing';

const require = createRequire(import.meta.url);
const { compileCss } = require('@ng-native/metro/css/compile.cjs');

// `null` for a build that names no platform, which is both of iOS and Android.
function compiled(css: string, platform: string | null = 'macos') {
  const warnings: string[] = [];
  const sheet = compileCss(css, 'app.css', {
    platform: platform ?? undefined,
    onUnsupported: (m: string) => warnings.push(m),
  });
  return { sheet: sheet as StyleSheet, declarations: sheet.rules[0]?.declarations, warnings };
}

const clip = (value: string) => {
  const { declarations, warnings } = compiled(`.a { clip-path: ${value} }`);
  assert.deepEqual(warnings, [], value);
  return declarations.experimental_clipPath;
};

describe('clip-path, on the macOS desktop host', () => {
  it('keeps a circle, its radius and its centre', () => {
    assert.deepEqual(clip('circle(5px at 100% 100%)'), { circle: 5, at: ['100%', '100%'] });
    assert.deepEqual(clip('circle()'), { circle: 'closest-side', at: ['50%', '50%'] });
    assert.deepEqual(clip('circle(farthest-side at left top)'), {
      circle: 'farthest-side',
      at: ['0%', '0%'],
    });
    assert.deepEqual(clip('circle(25%)'), { circle: '25%', at: ['50%', '50%'] });
  });

  it('keeps an ellipse, and an offset from the right or the bottom as a share less points', () => {
    assert.deepEqual(clip('ellipse(10px 50% at right 4px bottom 10%)'), {
      ellipse: [10, '50%'],
      at: [[100, -4], '90%'],
    });
    assert.deepEqual(clip('ellipse(closest-side farthest-side at 2px 3px)'), {
      ellipse: ['closest-side', 'farthest-side'],
      at: [2, 3],
    });
  });

  it('keeps an inset, with the corners it rounds', () => {
    assert.deepEqual(clip('inset(1px 2px 3px 4px)'), { inset: [1, 2, 3, 4] });
    assert.deepEqual(clip('inset(10% round 4px 50%)'), {
      inset: ['10%', '10%', '10%', '10%'],
      round: [
        [4, 4],
        ['50%', '50%'],
        [4, 4],
        ['50%', '50%'],
      ],
    });
  });

  it('keeps a polygon, its points and its fill rule', () => {
    assert.deepEqual(clip('polygon(0 0, 100% 0, 50% calc(100% - 4px))'), {
      polygon: [
        [0, 0],
        ['100%', 0],
        ['50%', [100, -4]],
      ],
    });
    // Points before the share, as written.
    assert.deepEqual(clip('polygon(0 0, calc(4px + 50%) 0, 0 1px)'), {
      polygon: [
        [0, 0],
        [[50, 4], 0],
        [0, 1],
      ],
    });
    assert.deepEqual(clip('polygon(evenodd, 0 0, 10px 0, 0 10px)'), {
      polygon: [
        [0, 0],
        [10, 0],
        [0, 10],
      ],
      evenOdd: true,
    });
  });

  it('keeps none, which takes away a clip a weaker rule gave', () => {
    assert.equal(clip('none'), null);
  });

  it('refuses what it cannot draw, with a warning', () => {
    for (const value of [
      'url(#c)',
      'path("M0 0 L10 10")',
      'circle(5px) padding-box',
      'content-box',
      'xywh(0 0 10px 10px)',
      'circle(25% at left 2px top)',
      'ellipse(1px 2px at 10% bottom 4px)',
    ]) {
      const { declarations, warnings } = compiled(`.a { clip-path: ${value} }`);
      assert.equal(declarations?.experimental_clipPath, undefined, value);
      assert.equal(warnings.length, 1, value);
    }
  });

  it('names a shape it cannot draw, and not a token there is none of', () => {
    const { warnings } = compiled('.a { clip-path: path("M0 0 L10 10") }');
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /'clip-path: path' is not a value native can take/);
  });

  it('refuses a token, which nothing reads on device', () => {
    const { sheet, warnings } = compiled('.a { clip-path: circle(var(--r)) }');
    assert.equal(sheet.rules.length, 0);
    assert.equal(warnings.length, 1);
  });
});

const CUT = 'radial-gradient(circle 9px at 100% 100%, transparent 8px, black 8.5px)';

describe('mask, on the macOS desktop host', () => {
  it('keeps gradient layers as a background image is kept', () => {
    const { declarations, warnings } = compiled(`.a { mask-image: ${CUT} }`);
    const background = compiled(`.a { background-image: ${CUT} }`).declarations;
    assert.deepEqual(warnings, []);
    assert.deepEqual(declarations.experimental_maskImage, background.experimental_backgroundImage);
    assert.equal(declarations.experimental_maskImage[0].type, 'radial-gradient');
  });

  it('keeps none as no layers', () => {
    assert.deepEqual(compiled('.a { mask-image: none }').declarations, {
      experimental_maskImage: [],
    });
  });

  it('keeps the size, position and repeat of each layer', () => {
    const { declarations, warnings } = compiled(
      '.a { mask-size: 10px 50%, cover; mask-position: right 2px bottom 0; mask-repeat: no-repeat }',
    );
    assert.deepEqual(warnings, []);
    const background = compiled(
      '.a { background-size: 10px 50%, cover; background-position: right 2px bottom 0; background-repeat: no-repeat }',
    ).declarations;
    assert.deepEqual(declarations, {
      experimental_maskSize: background.experimental_backgroundSize,
      experimental_maskPosition: background.experimental_backgroundPosition,
      experimental_maskRepeat: background.experimental_backgroundRepeat,
    });
  });

  it('reads the shorthand, setting what it leaves out back to its initial value', () => {
    const { declarations, warnings } = compiled(
      `.a { mask: ${CUT} no-repeat center / 50% 50%, linear-gradient(black, transparent) }`,
    );
    assert.deepEqual(warnings, []);
    const background = compiled(
      `.a { background: ${CUT} no-repeat center / 50% 50%, linear-gradient(black, transparent) }`,
    ).declarations;
    assert.deepEqual(declarations, {
      experimental_maskImage: background.experimental_backgroundImage,
      experimental_maskSize: background.experimental_backgroundSize,
      experimental_maskPosition: background.experimental_backgroundPosition,
      experimental_maskRepeat: background.experimental_backgroundRepeat,
    });
  });

  it('keeps calc() of a share and points in a position or a size as the two', () => {
    const { declarations, warnings } = compiled(
      '.a { mask-position: calc(100% - 10px) calc(50% + 2px), right calc(10% + 1px) top 0; mask-size: calc(100% - 24px) 100% }',
    );
    assert.deepEqual(warnings, []);
    assert.deepEqual(declarations.experimental_maskPosition, [
      { left: [100, -10], top: [50, 2] },
      { right: [10, 1], top: 0 },
    ]);
    assert.deepEqual(declarations.experimental_maskSize, [{ x: [100, -24], y: '100%' }]);
  });

  it("keeps calc() in the shorthand's position and size: a tab's concave feet", () => {
    const feet = 'radial-gradient(circle 12px at 0 0, transparent 98%, #000)';
    const { declarations, warnings } = compiled(
      `.a { mask: linear-gradient(#000, #000) 12px 0 / calc(100% - 24px) 100% no-repeat, ${feet} 0 100% / 12px 12px no-repeat }`,
    );
    assert.deepEqual(warnings, []);
    assert.equal(declarations.experimental_maskImage.length, 2);
    assert.deepEqual(declarations.experimental_maskSize, [
      { x: [100, -24], y: '100%' },
      { x: 12, y: 12 },
    ]);
    assert.deepEqual(declarations.experimental_maskPosition, [
      { left: 12, top: 0 },
      { left: 0, top: '100%' },
    ]);
  });

  it("settles a gradient's centre of calc() from the end it is near: an icon's cut-out", () => {
    const at = (centre: string) =>
      compiled(
        `.a { mask-image: radial-gradient(circle 13px at ${centre}, transparent 98%, #000) }`,
      ).declarations?.experimental_maskImage?.[0]?.position;
    assert.deepEqual(at('calc(100% - 12px) calc(100% - 12px)'), { right: 12, bottom: 12 });
    assert.deepEqual(at('calc(0% + 4px) calc(100% + 2px)'), { left: 4, bottom: -2 });
    // The same in a background, which draws the same gradient.
    const background = compiled(
      '.a { background-image: radial-gradient(circle 13px at calc(100% - 12px) 50%, transparent 98%, #000) }',
    ).declarations;
    assert.deepEqual(background.experimental_backgroundImage[0].position, {
      right: 12,
      top: '50%',
    });
  });

  it('refuses calc() where native has no form for it, saying so', () => {
    for (const css of [
      // A centre between the ends, which native places from a side by one length.
      'mask-image: radial-gradient(circle 4px at calc(50% + 2px) 0, #000, transparent)',
      // A stop, which native keeps as one length.
      'mask-image: linear-gradient(#000 calc(100% - 4px), transparent)',
      // A background, which native places by one length.
      'background-position: calc(100% - 10px) 0',
    ]) {
      const { warnings } = compiled(`.a { ${css} }`);
      assert.equal(warnings.length, 1, css);
      assert.match(warnings[0]!, /calc\(\)/, css);
    }
  });

  it('accepts the initial composite, mode, origin and clip, which change nothing', () => {
    const { declarations, warnings } = compiled(
      '.a { mask-composite: add; mask-mode: match-source; mask-origin: border-box; mask-clip: border-box }',
    );
    assert.deepEqual(warnings, []);
    assert.equal(declarations, undefined);
  });

  it('refuses what it cannot draw, with a warning', () => {
    for (const css of [
      'mask-image: url(icon.svg)',
      'mask: url(icon.svg) no-repeat',
      'mask-image: conic-gradient(red, blue)',
      'mask-composite: exclude',
      'mask-mode: luminance',
      'mask-origin: content-box',
      'mask-clip: padding-box',
      'mask-position: right 2px bottom',
      `mask: ${CUT} exclude`,
      `mask: ${CUT} luminance`,
      `mask: ${CUT} padding-box`,
      `mask-image: ${CUT.replace('8px', 'var(--r)')}`,
      'mask-image: linear-gradient(var(--c), black)',
      'mask: linear-gradient(var(--c), black)',
    ]) {
      const { declarations, warnings } = compiled(`.a { ${css} }`);
      assert.equal(declarations?.experimental_maskImage, undefined, css);
      assert.equal(warnings.length, 1, css);
      // An image file says where a mask of one is drawn, not that it is no background.
      if (css.includes('url(')) assert.match(warnings[0]!, /a mask of a url\(\)/, css);
    }
  });
});

describe('clip-path and mask where no host draws them', () => {
  for (const platform of ['ios', 'android', null]) {
    it(`refuses both on ${platform ?? 'iOS and Android'}, saying where they are drawn`, () => {
      const { sheet, warnings } = compiled(
        `.a { clip-path: circle(5px); mask-image: ${CUT}; mask-size: 10px }`,
        platform,
      );
      assert.equal(sheet.rules.length, 0);
      assert.equal(warnings.length, 3);
      for (const warning of warnings) assert.match(warning, /macOS/);
    });
  }

  it('leaves a library sheet read as a browser reads it to web-compat, as before', () => {
    const sheet = compileCss('.a { clip-path: inset(50%); mask-image: url(i.svg) }', 'lib', {
      generated: true,
      onUnsupported: () => {},
    });
    assert.deepEqual(sheet.rules[0].declarations, { clipped: true, maskImage: 'url("i.svg")' });
  });
});

describe('clip-path and mask, committed', () => {
  const css = `
    .a { clip-path: circle(5px at 100% 100%); mask-image: ${CUT}; mask-repeat: no-repeat }
    .a.off { clip-path: none; mask-image: none }
  `;

  it('reaches the view, and none takes the clip and the mask away again', () => {
    const fabric = createFakeFabric();
    const engine = new Engine(fabric, 1, { globalStyles: compiled(css).sheet });
    const view = engine.createElement('view');
    engine.setClasses(view, 'a');
    engine.appendChild(engine.root, view);
    engine.commit();
    const committed = () => fabric.committed[0] as FakeFabricNode;
    assert.deepEqual(committed().props['experimental_clipPath'], {
      circle: 5,
      at: ['100%', '100%'],
    });
    assert.equal((committed().props['experimental_maskImage'] as unknown[]).length, 1);
    engine.setClasses(view, 'a off');
    engine.commit();
    assert.equal(committed().props['experimental_clipPath'], null);
    assert.deepEqual(committed().props['experimental_maskImage'], []);
  });

  it("commits a mask's gradients as a background's, its colours as native reads them", () => {
    const fabric = createFakeFabric();
    const sheet = compiled(`.m { mask-image: ${CUT} } .b { background-image: ${CUT} }`).sheet;
    const engine = new Engine(fabric, 1, {
      globalStyles: sheet,
      processColor: (value) => `processed(${String(value)})`,
    });
    for (const name of ['m', 'b']) {
      const view = engine.createElement('view');
      engine.setClasses(view, name);
      engine.appendChild(engine.root, view);
    }
    engine.commit();
    const [mask, background] = fabric.committed as FakeFabricNode[];
    assert.deepEqual(
      mask!.props['experimental_maskImage'],
      background!.props['experimental_backgroundImage'],
    );
  });
});
