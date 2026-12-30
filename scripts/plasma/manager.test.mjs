import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createManager } from './manager.mjs';

test('replacing or removing children keeps the committed tree immutable and forgets old event handles', () => {
  const frames = [];
  const events = [];
  const manager = createManager((frame) => frames.push(frame));
  manager.registerEventHandler((...args) => events.push(args));
  const handle = { tag: 4 };
  const child = manager.createNode(4, 'RawText', 1, { text: 'first' }, handle);
  const parent = manager.createNode(2, 'Paragraph', 1, { color: 42 }, {});
  manager.appendChild(parent, child);
  manager.completeRoot(1, [parent]);
  manager.dispatch(4, 'topTouchStart', {});
  const changed = manager.cloneNodeWithNewProps(child, { text: 'second' });
  const clone = manager.cloneNodeWithNewChildrenAndProps(parent, [changed], { color: null });
  manager.completeRoot(1, [clone]);
  manager.completeRoot(1, [manager.cloneNodeWithNewChildren(clone)]);
  manager.dispatch(4, 'topTouchEnd', {});
  assert.deepEqual(events, [[handle, 'topTouchStart', { target: 4 }]]);
  assert.equal(frames[0][0].children[0].props.text, 'first');
  assert.equal(frames[0][0].props.color, 42);
  assert.equal(frames[1][0].children[0].props.text, 'second');
  assert.deepEqual(frames[1][0].props, {});
  assert.deepEqual(frames[2][0].children, []);
  assert.equal('handle' in frames[0][0], false);
});
