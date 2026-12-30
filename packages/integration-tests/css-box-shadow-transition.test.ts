/**
 * A `box-shadow` list eased by a transition or a `@keyframes` animation, as Chrome eases one: each
 * shadow's offsets, blur, spread and colour on their own, the shorter list made up with
 * transparent shadows of nothing, and a pair whose shadows disagree about `inset` discrete.
 *
 * The expected values are Chrome's, read with `getComputedStyle` from an animation of the same
 * two values paused at the same point. Chrome keeps a colour's alpha in 256ths, so where its
 * answer is a fraction of those (0.753 for 0.75) the case uses one that is not.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRequire } from 'node:module';
import { Engine, interpolate } from '@ng-native/fabric';
import { createFakeFabric, type FakeFabricNode } from '@ng-native/testing';

const require = createRequire(import.meta.url);
const flatten = (n: FakeFabricNode[]): FakeFabricNode[] =>
  n.flatMap((x) => [x, ...flatten(x.children)]);
const { compileCss } = require('@ng-native/metro/css/compile.cjs');

const shadowOf = (css: string): unknown =>
  css === 'none' ? [] : compileCss(`view { box-shadow: ${css} }`).rules[0].declarations.boxShadow;

/** A shadow as Chrome's computed style lists it, in the shape `boxShadow` takes. */
const shadow = (
  color: string,
  offsetX: number,
  offsetY: number,
  blurRadius: number,
  spreadDistance: number,
  inset = false,
) => ({ offsetX, offsetY, blurRadius, spreadDistance, color, inset });

const FOCUS_RING =
  '0 0 0 1px rgb(59, 130, 246), 0 1px 2px rgba(0,0,0,.06), 0 10px 28px -8px rgba(0,0,0,.14)';

describe('interpolating a box-shadow', () => {
  const at = (from: string, to: string, t: number) => interpolate(shadowOf(from), shadowOf(to), t);

  it('eases each part of a shadow on its own', () => {
    // Chrome: rgb(191, 0, 64) 0px 2px 4px 1px
    assert.deepEqual(at('0 1px 2px red', '0 5px 10px 4px blue', 0.25), [
      shadow('rgba(191, 0, 64, 1)', 0, 2, 4, 1),
    ]);
  });

  it('eases a focus ring in from none, each shadow from a transparent one of nothing', () => {
    // Chrome: rgba(59, 130, 246, 0.5) 0px 0px 0px 0.5px, rgba(0, 0, 0, 0.03) 0px 0.5px 1px 0px,
    // rgba(0, 0, 0, 0.07) 0px 5px 14px -4px
    assert.deepEqual(at('none', FOCUS_RING, 0.5), [
      shadow('rgba(59, 130, 246, 0.5)', 0, 0, 0, 0.5),
      shadow('rgba(0, 0, 0, 0.03)', 0, 0.5, 1, 0),
      shadow('rgba(0, 0, 0, 0.07)', 0, 5, 14, -4),
    ]);
  });

  it('keeps the blur at 0 when an overshooting curve takes it past its end', () => {
    // Chrome clamps it on the same frame; GTK asserts on a negative blur and crashes the app.
    const [eased] = at('0 0 8px red', '0 0 0 3px blue', 1.1) as { blurRadius: number }[];
    assert.equal(eased!.blurRadius, 0);
  });

  it('eases one out to none the same way', () => {
    // Chrome: rgba(59, 130, 246, 0.5) 0px 0px 0px 0.5px, rgba(0, 0, 0, 0.03) 0px 0.5px 1px 0px
    assert.deepEqual(at('0 0 0 1px rgb(59, 130, 246), 0 1px 2px rgba(0,0,0,.06)', 'none', 0.5), [
      shadow('rgba(59, 130, 246, 0.5)', 0, 0, 0, 0.5),
      shadow('rgba(0, 0, 0, 0.03)', 0, 0.5, 1, 0),
    ]);
  });

  it('makes up a shorter list with shadows of nothing, inset where the longer one is', () => {
    // Chrome: rgb(128, 0, 0) 0px 3px 6px 0px, rgba(0, 0, 255, 0.5) 0px 0px 0px 1px inset
    assert.deepEqual(at('0 2px 4px black', '0 4px 8px red, inset 0 0 0 2px blue', 0.5), [
      shadow('rgba(128, 0, 0, 1)', 0, 3, 6, 0),
      shadow('rgba(0, 0, 255, 0.5)', 0, 0, 0, 1, true),
    ]);
  });

  it('steps a pair that disagrees about inset, as Chrome does', () => {
    // Chrome, paused at 0.4: rgb(255, 0, 0) 0px 0px 2px 0px inset. Nothing in between.
    assert.deepEqual(at('inset 0 0 2px red', '0 0 4px blue', 0.4), shadowOf('inset 0 0 2px red'));
  });

  it('steps a pair with a part that has nothing between, rather than painting half of it', () => {
    // A platform colour bound on an element has no channels to mix, and a length in a unit the
    // other end does not share has no amount between them.
    const red = shadow('rgb(255, 0, 0)', 0, 0, 4, 0);
    const platform = { ...red, color: { semantic: ['label'] } };
    assert.deepEqual(interpolate([red], [platform], 0.4), [red]);
    assert.deepEqual(interpolate([red], [{ ...red, blurRadius: '50%' }], 0.4), [red]);
  });
});

describe('transitioning a box-shadow', () => {
  function focusable(css: string) {
    let now = 1000;
    const fabric = createFakeFabric();
    const engine = new Engine(fabric, 1, {
      globalStyles: compileCss(css) as never,
      now: () => now,
    });
    const view = engine.createElement('view');
    engine.appendChild(engine.root, view);
    engine.commit();
    return {
      engine,
      view,
      painted: () => flatten(fabric.committed)[0]?.props['boxShadow'],
      tick(ms: number) {
        now += ms;
        engine.advanceAnimations();
        engine.commit();
      },
    };
  }

  it("eases a composer's focus ring in, rather than snapping it on", () => {
    const box = focusable(`
      view { box-shadow: 0 1px 2px rgba(0,0,0,.06); transition: box-shadow 100ms linear }
      view.focused { box-shadow: ${FOCUS_RING} }
    `);
    box.engine.setClasses(box.view, 'focused');
    box.engine.commit();
    box.tick(50);
    // Chrome, halfway: rgba(56, 123, 232, 0.53) 0px 0.5px 1px 0.5px, rgba(0, 0, 0, 0.03) 0px 0.5px
    // 1px 0px, rgba(0, 0, 0, 0.07) 0px 5px 14px -4px. The resting shadow pairs with the ring's first.
    assert.deepEqual(box.painted(), [
      shadow('rgba(56, 123, 232, 0.53)', 0, 0.5, 1, 0.5),
      shadow('rgba(0, 0, 0, 0.03)', 0, 0.5, 1, 0),
      shadow('rgba(0, 0, 0, 0.07)', 0, 5, 14, -4),
    ]);
    box.tick(50);
    assert.deepEqual(box.painted(), shadowOf(FOCUS_RING), 'and it arrives');
  });

  it('eases a ring in on a view that had no shadow at all, and out again', () => {
    // `none` is a shadow list with nothing in it, so one nothing set eases as `none` does.
    const box = focusable(`
      view { transition: box-shadow 100ms linear }
      view.focused { box-shadow: 0 0 0 3px rgb(59, 130, 246) }
    `);
    box.engine.setClasses(box.view, 'focused');
    box.engine.commit();
    box.tick(50);
    // Chrome, halfway from none: rgba(59, 130, 246, 0.5) 0px 0px 0px 1.5px
    assert.deepEqual(box.painted(), [shadow('rgba(59, 130, 246, 0.5)', 0, 0, 0, 1.5)]);
    box.tick(50);
    box.engine.setClasses(box.view, '');
    box.engine.commit();
    box.tick(50);
    assert.deepEqual(box.painted(), [shadow('rgba(59, 130, 246, 0.5)', 0, 0, 0, 1.5)]);
    box.tick(50);
    assert.equal(box.painted(), null, 'and at the end the shadow is taken off');
  });

  it('eases a ring whose colour is a token and whose blur is in em', () => {
    // The parts a token or the font size gives are worked out before the transition reads them.
    const box = focusable(`
      view { --ring: rgb(59, 130, 246); font-size: 10px; transition: box-shadow 100ms linear }
      view.focused { box-shadow: 0 0 1em 2px var(--ring) }
    `);
    box.engine.setClasses(box.view, 'focused');
    box.engine.commit();
    box.tick(50);
    // Chrome, halfway from none: rgba(59, 130, 246, 0.5) 0px 0px 5px 1px
    assert.deepEqual(box.painted(), [shadow('rgba(59, 130, 246, 0.5)', 0, 0, 5, 1)]);
  });

  it('changes a pair that disagrees about inset at once', () => {
    const box = focusable(`
      view { box-shadow: inset 0 0 2px red; transition: box-shadow 100ms linear }
      view.focused { box-shadow: 0 0 4px blue }
    `);
    box.engine.setClasses(box.view, 'focused');
    box.engine.commit();
    box.tick(10);
    assert.deepEqual(box.painted(), shadowOf('0 0 4px blue'));
  });
});

describe('a box-shadow in @keyframes', () => {
  it('eases between the frames', () => {
    let now = 1000;
    const fabric = createFakeFabric();
    const engine = new Engine(fabric, 1, {
      globalStyles: compileCss(`
        @keyframes halo { from { box-shadow: 0 1px 2px red } to { box-shadow: 0 5px 10px 4px blue } }
        view { animation: halo 100ms linear }
      `) as never,
      now: () => now,
    });
    const view = engine.createElement('view');
    engine.appendChild(engine.root, view);
    engine.commit();
    now += 25;
    engine.advanceAnimations();
    engine.commit();
    // Chrome, a quarter through: rgb(191, 0, 64) 0px 2px 4px 1px
    assert.deepEqual(flatten(fabric.committed)[0]?.props['boxShadow'], [
      shadow('rgba(191, 0, 64, 1)', 0, 2, 4, 1),
    ]);
  });
});
