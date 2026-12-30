export function createManager(commit) {
  let handles = new Map();
  let handler;
  function clone(node, children, props) {
    const merged = { ...node.props, ...props };
    for (const key of Object.keys(merged)) if (merged[key] === null) delete merged[key];
    return { ...node, props: merged, children: [...children] };
  }
  return {
    createNode(id, kind, root, props, handle) {
      return { id, kind, props: props ?? {}, children: [], handle };
    },
    cloneNodeWithNewChildren: (node, children = []) => clone(node, children),
    cloneNodeWithNewProps: (node, props) => clone(node, node.children, props),
    cloneNodeWithNewChildrenAndProps: clone,
    appendChild(parent, child) {
      parent.children.push(child);
      return parent;
    },
    createChildSet: () => [],
    appendChildToSet(set, child) {
      set.push(child);
    },
    completeRoot(root, set) {
      const next = new Map();
      function visit({ id, kind, props, children, handle }) {
        next.set(id, handle);
        const radius = props.borderTopLeftRadius;
        if (
          radius != null &&
          radius === props.borderTopRightRadius &&
          radius === props.borderBottomLeftRadius &&
          radius === props.borderBottomRightRadius
        )
          props = { ...props, borderRadius: radius };
        return { id, kind, props, children: children.map(visit) };
      }
      const tree = set.map(visit);
      handles = next;
      commit(tree);
    },
    registerEventHandler(fn) {
      handler = fn;
    },
    dispatch(id, event, payload) {
      if (handles.has(id)) handler?.(handles.get(id), event, { ...payload, target: id });
    },
  };
}
