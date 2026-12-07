#include "ngn/drawn-children.h"

#include <react/renderer/components/view/ViewProps.h>

namespace ngn {

using facebook::react::ShadowNode;
using facebook::react::ShadowNodeTraits;
using Trait = facebook::react::ShadowNodeTraits::Trait;

namespace {

// Marks a view whose FormsStackingContext this file set, so that an append can take it back.
// React Native's traits stop at bit 14; a clone copies the bit, and keepDrawnChildren clears it.
constexpr auto kKeptChildren = static_cast<Trait>(1 << 30);

// A ShadowNode's traits are protected: React Native's own shadow nodes set them as they are made.
struct TraitsAccess : ShadowNode {
  static ShadowNodeTraits &of(ShadowNode &node) {
    return node.*(&TraitsAccess::traits_);
  }
};

bool positioned(const ShadowNode &node) {
  const auto *props = dynamic_cast<const facebook::react::ViewProps *>(node.getProps().get());
  return props != nullptr && props->yogaStyle.positionType() != facebook::yoga::PositionType::Static;
}

// Whether Fabric, slicing a stacking context with `parent` flattened into it, would order `child`
// or a view flattened along with it anywhere but straight after `parent`
// (sliceChildShadowNodeViewPairs): one with a z-index (its order index), sorted across the whole
// stacking context, or a positioned one under a static `parent`, which goes after every static
// view.
bool orderedPast(const ShadowNode &parent, const ShadowNode &child, bool staticParent) {
  const auto &traits = child.getTraits();
  // Fabric mounts no hidden view, nor anything under it.
  if (traits.check(Trait::Hidden)) {
    return false;
  }
  if (child.getOrderIndex() != 0 || (staticParent && positioned(child))) {
    return true;
  }
  bool childrenFlattened = (!traits.check(Trait::FormsStackingContext) &&
                            !parent.getTraits().check(Trait::ChildrenFormStackingContext)) ||
      traits.check(Trait::ForceFlattenView);
  if (!childrenFlattened) {
    return false;
  }
  for (const auto &grandchild : child.getChildren()) {
    if (orderedPast(child, *grandchild, staticParent)) {
      return true;
    }
  }
  return false;
}

} // namespace

void keepDrawnChildren(ShadowNode &view) {
  auto &traits = TraitsAccess::of(view);
  // React Native's own traits for these props: a clone's initialize() has set FormsStackingContext
  // afresh, but copied this mark from its source.
  traits.unset(kKeptChildren);
  if (!traits.check(Trait::FormsView) || traits.check(Trait::FormsStackingContext)) {
    return;
  }
  bool staticView = !positioned(view);
  for (const auto &child : view.getChildren()) {
    if (orderedPast(view, *child, staticView)) {
      return;
    }
  }
  traits.set(Trait::FormsStackingContext);
  traits.set(kKeptChildren);
}

void keepDrawnChildrenAfterAppend(ShadowNode &view, const ShadowNode &child) {
  auto &traits = TraitsAccess::of(view);
  if (traits.check(kKeptChildren) && orderedPast(view, child, !positioned(view))) {
    traits.unset(Trait::FormsStackingContext);
    traits.unset(kKeptChildren);
  }
}

} // namespace ngn
