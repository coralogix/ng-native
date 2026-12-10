/**
 * The platform now puts a safe-area provider around each window's root, so the
 * `<safe-area-provider>` an app wrapped its root component's template in measures what the
 * platform's does and reports nothing.
 *
 * In each file that mounts an app with `mount` from `@ng-native/platform`, each root component it
 * mounts is found through its relative import. Where that component's template, inline or in its
 * `templateUrl`, has a `<safe-area-provider>` with no attributes at its top level, the element
 * goes and what it held moves out one level. `SafeAreaProvider` then leaves the
 * component's `imports` and the import from `@ng-native/components`, when nothing else in the file
 * uses it. One with attributes is noted rather than changed: a class or style on it is the app's.
 * A provider anywhere else, such as a modal's, is left alone: a presented screen needs its own.
 */
const { applied, scriptKind, SOURCE, typescript } = require('./move-imports.cjs');
const { files } = require('./host.cjs');

/** An element's tag, or a comment, which holds no tags. */
const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;

/** The first `<safe-area-provider>` at the template's top level, and its closing tag. */
function topLevelProvider(template) {
  let depth = 0;
  let open = null;
  for (const tag of template.matchAll(TAG)) {
    const [, closing, name, , selfClosing] = tag;
    if (!name) continue;
    if (closing) {
      depth--;
      if (open && depth === 0 && name === 'safe-area-provider') return { open, close: tag };
    } else if (!selfClosing) {
      if (depth === 0 && name === 'safe-area-provider' && !open) open = tag;
      depth++;
    }
  }
  return null;
}

/** Where the line `at` is on starts, and where the next one does. */
function lineAround(text, at) {
  const start = text.lastIndexOf('\n', at - 1) + 1;
  const end = text.indexOf('\n', at);
  return { start, end: end === -1 ? text.length : end + 1 };
}

/**
 * The template without its bare top-level provider, as text, or the offset of one it leaves for the
 * developer: one with attributes, or one sharing a line with something else. Null when it has none.
 */
function unwrapped(template) {
  const found = topLevelProvider(template);
  if (!found) return null;
  const { open, close } = found;
  const attributes = open[3].trim();
  if (/reportInsets/.test(attributes)) return null;
  const opened = lineAround(template, open.index);
  const closed = lineAround(template, close.index);
  const alone = (line, tag) => template.slice(line.start, line.end).trim() === tag[0];
  if (attributes || !alone(opened, open) || !alone(closed, close)) return { at: open.index };
  const inner = template.slice(opened.end, closed.start).replace(/^ {2}/gm, '');
  return { text: template.slice(0, opened.start) + inner + template.slice(closed.end) };
}

/** The relative module each root component `mount` is given comes from, and its name there. */
function mounted(ts, source) {
  const fromPlatform = source.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      statement.moduleSpecifier.text === '@ng-native/platform' &&
      /\bmount\b/.test(statement.importClause?.getText() ?? ''),
  );
  if (!fromPlatform) return [];
  const components = new Set();
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'mount' &&
      node.arguments[1] &&
      ts.isIdentifier(node.arguments[1])
    ) {
      components.add(node.arguments[1].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  const roots = [];
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const spec = statement.moduleSpecifier.text;
    const bindings = statement.importClause?.namedBindings;
    const names = bindings && ts.isNamedImports(bindings) ? bindings.elements : [];
    for (const element of names) {
      if (components.has(element.name.text) && spec.startsWith('.')) {
        roots.push({ spec, name: (element.propertyName ?? element.name).text });
      }
    }
  }
  return roots;
}

/** `dir/spec`, without `.` and `..` segments. */
function joined(dir, spec) {
  const parts = dir ? dir.split('/') : [];
  for (const part of spec.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}

const dirOf = (file) => file.slice(0, Math.max(0, file.lastIndexOf('/')));

/** The edit that takes `element` out of the list it is in, with its comma. */
function removal(list, element) {
  const at = list.indexOf(element);
  const next = list[at + 1];
  const previous = list[at - 1];
  if (next) return { start: element.getStart(), end: next.getStart(), text: '' };
  if (previous) return { start: previous.getEnd(), end: element.getEnd(), text: '' };
  return { start: element.getStart(), end: element.getEnd(), text: '' };
}

/** The edits that stop the file importing `SafeAreaProvider`, into the component and the file. */
function importRemovals(ts, source) {
  const edits = [];
  const visit = (node) => {
    if (ts.isArrayLiteralExpression(node)) {
      const element = node.elements.find(
        (e) => ts.isIdentifier(e) && e.text === 'SafeAreaProvider',
      );
      if (element) edits.push(removal(node.elements, element));
    }
    if (
      ts.isNamedImports(node) &&
      node.parent.parent.moduleSpecifier.text === '@ng-native/components'
    ) {
      const element = node.elements.find((e) => e.name.text === 'SafeAreaProvider');
      const declaration = node.parent.parent;
      if (element && node.elements.length === 1 && !node.parent.name) {
        // The whole import, with its line.
        edits.push({ start: declaration.getStart(), end: declaration.getEnd() + 1, text: '' });
      } else if (element) edits.push(removal(node.elements, element));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return edits;
}

/** The line a position is on, counting from one. */
const lineOf = (text, at) => text.slice(0, at).split('\n').length;

const NOTE =
  ' wraps the root component, which the platform now puts in a safe-area provider of its own. ' +
  'It reports nothing there: remove it, and move what is on it to an element inside.';

const parse = (ts, file, text) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(ts, file));

/** The string-valued properties of a class's decorators, as `[key, literal]`. */
function decoratorStrings(ts, node) {
  const pairs = [];
  for (const decorator of ts.getDecorators?.(node) ?? []) {
    const call = decorator.expression;
    const [config] = ts.isCallExpression(call) ? call.arguments : [];
    if (!config || !ts.isObjectLiteralExpression(config)) continue;
    for (const property of config.properties) {
      const value = ts.isPropertyAssignment(property) && property.initializer;
      if (value && ts.isStringLiteralLike(value)) pairs.push([property.name.getText(), value]);
    }
  }
  return pairs;
}

/** The `template` and `templateUrl` literals in the decorator of the class named `name`. */
function templatesOf(ts, source, name) {
  const found = { inline: [], url: [] };
  const visit = (node) => {
    const pairs = ts.isClassDeclaration(node) && node.name?.text === name;
    for (const [key, value] of pairs ? decoratorStrings(ts, node) : []) {
      if (key === 'template') found.inline.push(value);
      if (key === 'templateUrl') found.url.push(value);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The note for a provider this migration leaves for the developer. */
const noteAt = (file, text, at) => `${file}:${lineOf(text, at)}: <safe-area-provider>${NOTE}`;

/** The edits that unwrap each inline template, with a note for each it leaves. */
function inlineEdits(file, text, values, notes) {
  const edits = [];
  for (const value of values) {
    const next = unwrapped(value.getText().slice(1, -1));
    const start = value.getStart() + 1;
    if (next?.text !== undefined) edits.push({ start, end: value.getEnd() - 1, text: next.text });
    else if (next) notes.push(noteAt(file, text, start + next.at));
  }
  return edits;
}

/** Unwraps each template file, with a note for each it leaves. True when one changed. */
function unwrapFiles(host, paths, notes) {
  let changed = false;
  for (const path of paths) {
    const markup = host.read(path) ?? '';
    const next = unwrapped(markup);
    if (next?.text !== undefined) {
      host.write(path, next.text);
      changed = true;
    } else if (next) notes.push(noteAt(path, markup, next.at));
  }
  return changed;
}

/** Unwraps the root component in `file`, the one named `name`, and answers the notes. */
function unwrapRoot(ts, host, file, name) {
  const text = host.read(file);
  if (text === null) return [];
  const notes = [];
  const templates = templatesOf(ts, parse(ts, file, text), name);
  const edits = inlineEdits(file, text, templates.inline, notes);
  const paths = templates.url.map((value) => joined(dirOf(file), value.text));
  const changedFiles = unwrapFiles(host, paths, notes);
  if (!edits.length && !changedFiles) return notes;
  const rest = applied(text, edits);
  const markup = rest + paths.map((path) => host.read(path) ?? '').join('');
  const stillUsed = markup.includes('<safe-area-provider');
  host.write(file, stillUsed ? rest : applied(rest, importRemovals(ts, parse(ts, file, rest))));
  return notes;
}

/** The module `spec` names from `dir`, as a file in the workspace, or null. */
function resolved(host, dir, spec) {
  const path = joined(dir, spec);
  for (const candidate of [path, `${path}.ts`, `${path}/index.ts`]) {
    if (host.read(candidate) !== null) return candidate;
  }
  return null;
}

/** @param {import('./host.cjs').Host} host */
function rootSafeAreaProvider(host) {
  const ts = typescript();
  const notes = [];
  for (const file of files(host)) {
    const text = SOURCE.test(file) ? host.read(file) : null;
    if (text === null || !text.includes('@ng-native/platform') || !text.includes('mount('))
      continue;
    for (const root of mounted(ts, parse(ts, file, text))) {
      const component = resolved(host, dirOf(file), root.spec);
      if (component) notes.push(...unwrapRoot(ts, host, component, root.name));
    }
  }
  return notes;
}

module.exports = { rootSafeAreaProvider };
