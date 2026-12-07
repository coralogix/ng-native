// On macOS, a View that Fabric mounts (one that draws a background, a border or a shadow, or has a
// test ID) keeps its children under it rather than letting Fabric flatten them into its parent.
//
// Fabric flattens a view that is mounted but forms no stacking context: its children are mounted
// beside it, under the nearest ancestor that keeps its own. A list of rows that each draw a
// background then mounts every row's content as siblings of the rows, in one parent. AppKit takes
// longer to remove a view the more siblings it has, so clearing such a list grows with the square
// of its length. Kept under their row, the children are a few siblings each.
//
// A drawn view still flattens when keeping its children would change the order things draw in:
// when a view that would be flattened into its parent with it has a `z-index`, or, under a view
// that is not positioned, a `position` other than `static`. Fabric orders those across the whole
// stacking context, past the view's later siblings, as CSS does.
#pragma once

#include <react/renderer/core/ShadowNode.h>

namespace ngn {

// Whether the host keeps a drawn View's children under it: on macOS only. GTK unparents a widget
// in constant time, whatever its siblings.
#if defined(__APPLE__)
inline constexpr bool kDrawnViewsKeepChildren = true;
#else
inline constexpr bool kDrawnViewsKeepChildren = false;
#endif

// Sets a View's traits once React Native's have been: after it is created or cloned, with the
// children it has then.
void keepDrawnChildren(facebook::react::ShadowNode &view);

// After `child` is appended to `view`: lets the view's children be flattened again when `child`
// would be ordered past it.
void keepDrawnChildrenAfterAppend(facebook::react::ShadowNode &view, const facebook::react::ShadowNode &child);

} // namespace ngn
