/**
 * `clip-path` and `mask` in an app's own sheet, which the macOS desktop host draws as a view's
 * layer mask. No React Native prop says either, so iOS and Android are refused them (see
 * `assertClipDrawn` in compile.cjs).
 *
 * A basic shape is `experimental_clipPath`, against the border box:
 *
 * - `{ circle: r, at: [x, y] }`, with `r` a length, `closest-side` or `farthest-side`;
 * - `{ ellipse: [rx, ry], at: [x, y] }`;
 * - `{ inset: [top, right, bottom, left], round?: [[x, y] x 4] }`, corners from the top left;
 * - `{ polygon: [[x, y], ...], evenOdd?: true }`;
 * - `null` for `none`.
 *
 * Each length is points, a percentage of the box as `'50%'`, or `[percent, points]` for both
 * (`right 4px` is `[100, -4]`), which the host settles against the box as Chrome does.
 *
 * A mask's layers are gradients, kept as `background-image` keeps them, in
 * `experimental_maskImage`, `experimental_maskSize`, `experimental_maskPosition` and
 * `experimental_maskRepeat`. They add up (`mask-composite: add`) and the mask is their alpha,
 * placed in the border box (`mask-origin` and `mask-clip`), which are the initial values; any
 * other is refused.
 */
const { CssUnsupported, round } = require('./values.cjs');

const BACKGROUND = {
  'mask-image': 'background-image',
  'mask-size': 'background-size',
  'mask-position': 'background-position',
  'mask-repeat': 'background-repeat',
};

const MASK_PROP = /^experimental_background/;

/**
 * The translators for `clip-path` and the mask properties, given `translate` to read a mask's
 * layers as a background's.
 */
function clipMaskTranslators(translate) {
  /** A background's props for `property` written as a background, renamed to a mask's. */
  const asBackground = (property, value, out, context) => {
    const layers = {};
    translate(property, value, layers, context);
    for (const [key, layer] of Object.entries(layers)) {
      if (!MASK_PROP.test(key)) continue;
      out[key.replace(MASK_PROP, 'experimental_mask')] = layer;
    }
  };
  return [
    [
      'clip-path',
      (property, value, out, context) => (out.experimental_clipPath = clipPath(value, context)),
    ],
    ...Object.entries(BACKGROUND).map(([mask, background]) => [
      mask,
      (property, value, out, context) => {
        if (property === 'mask-position') value.forEach((one) => noThreeValues(one, context));
        if (property === 'mask-image') value.forEach((one) => noUrl(one, context));
        // Read in the mask's own name, where a size and a position keep calc() (values.cjs).
        asBackground(background, value, out, property);
      },
    ]),
    [
      'mask',
      (property, value, out, context) => {
        for (const layer of value) {
          noUrl(layer.image, context);
          initialOnly('mask-composite', layer.composite, context);
          initialOnly('mask-mode', layer.mode, context);
          initialOnly('mask-origin', layer.origin, context);
          initialOnly('mask-clip', layer.clip?.value ?? layer.clip?.type, context);
        }
        const background = value.map(({ image, position, size, repeat }) => ({
          image,
          position,
          size,
          repeat,
        }));
        // A layer of no image, or all none: no mask, as `mask-image: none`.
        const painted = background.filter((layer) => layer.image?.type !== 'none');
        if (!painted.length) {
          out.experimental_maskImage = [];
          return;
        }
        asBackground('background', withColour(painted), out, property);
      },
    ],
    ...Object.keys(INITIAL).map((property) => [
      property,
      (_, value, __, context) =>
        value.forEach((one) => initialOnly(property, one?.value ?? one?.type ?? one, context)),
    ]),
  ];
}

/** The background shorthand's layers for a mask's, the last with the colour it needs. */
const withColour = (layers) =>
  layers.map((layer, at) =>
    at === layers.length - 1
      ? { ...layer, color: { type: 'rgb', r: 0, g: 0, b: 0, alpha: 0 } }
      : { ...layer, color: undefined },
  );

/** A mask of an image file, which only a library's sheet has drawn, by `@ng-native/web-compat`. */
function noUrl(image, context) {
  if (image?.type !== 'url') return;
  throw new CssUnsupported(
    `${context}: a mask of a url() is drawn only for a library's stylesheet, by ` +
      `@ng-native/web-compat. In an app's own, draw an icon with <svg> or @ng-native/icons.`,
  );
}

/** The one value of each mask property a host draws: what it is when unset. */
const INITIAL = {
  'mask-composite': ['add'],
  'mask-mode': ['match-source', 'alpha'],
  'mask-origin': ['border-box'],
  'mask-clip': ['border-box'],
};

function initialOnly(property, value, context) {
  if (INITIAL[property].includes(value)) return;
  throw new CssUnsupported(
    `${context}: '${property}: ${value}' is not drawn. A mask's layers add up, by their alpha, ` +
      `placed in the border box, and nothing else.`,
  );
}

/**
 * A position of three values: a side with an offset on one axis alone. A shape's centre and
 * `mask-position` are `<position>`, which has none, where `background-position` and the `mask`
 * shorthand take one.
 */
function noThreeValues(position, context) {
  const offset = [position.x, position.y].filter((one) => one.type === 'side' && one.offset);
  if (offset.length !== 1) return;
  throw new CssUnsupported(
    `${context}: a position here is one, two or four values, and a browser drops three.`,
  );
}

const SHAPES = 'circle(), ellipse(), inset() and polygon()';

/** `clip-path`, as `experimental_clipPath`. */
function clipPath(value, context) {
  if (value?.type === 'none') return null;
  if (value?.type !== 'shape') {
    throw new CssUnsupported(
      `${context}: a clip is drawn from a basic shape, ${SHAPES}, and this is a ${value?.type}.`,
    );
  }
  if (value.referenceBox !== 'border-box') {
    throw new CssUnsupported(
      `${context}: a clip is drawn against the border box, and this is against the ${value.referenceBox}.`,
    );
  }
  const { type, value: shape } = value.shape;
  const at = (position) => {
    noThreeValues(position, context);
    return [axis(position.x, context), axis(position.y, context)];
  };
  if (type === 'circle') {
    return { circle: radius(shape.radius, context), at: at(shape.position) };
  }
  if (type === 'ellipse') {
    return {
      ellipse: [radius(shape.radiusX, context), radius(shape.radiusY, context)],
      at: at(shape.position),
    };
  }
  if (type === 'inset') return inset(shape, context);
  if (type === 'polygon') {
    return {
      polygon: shape.points.map(({ x, y }) => [size(x, context), size(y, context)]),
      ...(shape.fillRule === 'evenodd' ? { evenOdd: true } : {}),
    };
  }
  throw new CssUnsupported(`${context}: a clip is drawn from ${SHAPES}, and this is ${type}().`);
}

function inset(shape, context) {
  const out = { inset: shape.rect.map((edge) => size(edge, context)) };
  const corners = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map((corner) =>
    shape.radius[corner].map((one) => size(one, context)),
  );
  if (corners.some((corner) => corner.some((one) => one !== 0))) out.round = corners;
  return out;
}

function radius(value, context) {
  if (value.type === 'closest-side' || value.type === 'farthest-side') return value.type;
  return size(value.value, context);
}

/** A coordinate of a shape's centre: a keyword, a length, or a side with an offset from it. */
function axis(value, context) {
  if (value.type === 'center') return '50%';
  if (value.type === 'length') return size(value.value, context);
  const end = value.side === 'right' || value.side === 'bottom';
  if (!value.offset) return end ? '100%' : '0%';
  const offset = size(value.offset, context);
  if (!end) return offset;
  const [percent, points] = parts(offset);
  return points === 0 ? `${round(100 - percent)}%` : [round(100 - percent), round(-points)];
}

/** A length as `[percent, points]`. */
const parts = (one) =>
  typeof one === 'number' ? [0, one] : typeof one === 'string' ? [parseFloat(one), 0] : one;

/** A length, a percentage or a sum of the two in calc(), as the host reads it. */
function size(value, context) {
  if (value.type === 'percentage') return `${round(value.value * 100)}%`;
  if (value.type === 'dimension') {
    const { unit, value: n } = value.value;
    if (unit === 'px') return round(n);
  }
  // calc() of a percentage and points, through the wrappers lightningcss puts around it.
  let sum = value;
  while (['calc', 'function', 'value'].includes(sum?.type)) sum = sum.value;
  if (sum?.type === 'sum' && sum.value.length === 2) {
    const [a, b] = sum.value.map((term) => parts(size(term, context)));
    return [round(a[0] + b[0]), round(a[1] + b[1])];
  }
  if (sum !== value && sum) return size(sum, context);
  throw new CssUnsupported(
    `${context}: a clip's lengths are points, percentages of the box, or calc() of the two.`,
  );
}

module.exports = { clipMaskTranslators };
