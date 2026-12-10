// The desktop view props interface: the View props React Native's cross-platform ViewProps drop
// and the desktop needs. `focusable` and `tabIndex`, which Tab order reads; `desktopCursor`, the
// CSS cursors React Native's `cursor` (auto and pointer) lacks; `scrollbarWidth` and
// `scrollbarGutter` on a scroll view; and the opt-ins for the desktop's element events,
// `onDoubleClick`, `onContextMenu`, `onWheel`, `onKeyDown` and `onKeyUp`, and `handledKeys`
// (input-dispatcher.h).
//
// The core registers View and ScrollView with descriptors whose props carry them, and reports them
// to the backend as plain values through DesktopPropsSink when a view is created and whenever they
// change.
#pragma once

#include "ngn/desktop-props.h"
#include "ngn/drawn-children.h"
#include "ngn/scrollers.h"

#include <react/renderer/components/scrollview/ScrollViewProps.h>
#include <react/renderer/components/scrollview/ScrollViewShadowNode.h>
#include <react/renderer/components/view/ViewProps.h>
#include <react/renderer/components/view/ViewShadowNode.h>
#include <react/renderer/core/ConcreteComponentDescriptor.h>

#include <optional>
#include <type_traits>

namespace ngn {

// The desktop props an update sets, on top of `source`'s.
DesktopProps parseDesktopProps(
    const facebook::react::PropsParserContext &context,
    const DesktopProps &source,
    const facebook::react::RawProps &rawProps);

// A `fontSmoothing` keyword: anything but `antialiased` and `none` is `auto`. A paragraph's, a text
// input's and a native control's.
void fromRawValue(
    const facebook::react::PropsParserContext &context,
    const facebook::react::RawValue &value,
    FontSmoothing &result);

// The ARIA states and counts an update sets, on top of `source`'s: a view's and a text input's.
AriaFields parseAriaFields(
    const facebook::react::PropsParserContext &context,
    const AriaFields &source,
    const facebook::react::RawProps &rawProps);

class DesktopViewProps final : public facebook::react::ViewProps, public HasDesktopProps {
 public:
  DesktopViewProps() = default;
  DesktopViewProps(
      const facebook::react::PropsParserContext &context,
      const DesktopViewProps &sourceProps,
      const facebook::react::RawProps &rawProps);
  // A View's props with the desktop props unset.
  explicit DesktopViewProps(const facebook::react::ViewProps &viewProps) : facebook::react::ViewProps(viewProps) {}
};

class DesktopScrollViewProps final : public facebook::react::ScrollViewProps, public HasDesktopProps {
 public:
  DesktopScrollViewProps() = default;
  DesktopScrollViewProps(
      const facebook::react::PropsParserContext &context,
      const DesktopScrollViewProps &sourceProps,
      const facebook::react::RawProps &rawProps);
  explicit DesktopScrollViewProps(const facebook::react::ScrollViewProps &props)
      : facebook::react::ScrollViewProps(props) {}
};

// The desktop props of any props object: a View's own, or the defaults for anything else.
DesktopProps desktopProps(const facebook::react::Props &props);

// React Native's component with `DesktopPropsT`, which derives from the props its shadow node
// reads. Everything else (traits, flattening, state, measuring) is the shadow node's own, but for
// a View on macOS, which keeps the children of a view that draws a box (drawn-children.h).
template <class ShadowNodeT, class DesktopPropsT>
class DesktopPropsComponentDescriptor final : public facebook::react::ConcreteComponentDescriptor<ShadowNodeT> {
  using Base = facebook::react::ConcreteComponentDescriptor<ShadowNodeT>;
  using BaseProps = typename ShadowNodeT::ConcreteProps;

 public:
  explicit DesktopPropsComponentDescriptor(const facebook::react::ComponentDescriptorParameters &parameters)
      : Base(parameters, preparedParser()) {}

  // ConcreteComponentDescriptor::cloneProps's classic path, constructing DesktopPropsT.
  facebook::react::Props::Shared cloneProps(
      const facebook::react::PropsParserContext &context,
      const facebook::react::Props::Shared &props,
      facebook::react::RawProps rawProps) const override {
    if (!props && rawProps.isEmpty()) {
      return ShadowNodeT::defaultSharedProps();
    }
    rawProps.parse(this->rawPropsParser_);
    static const DesktopPropsT defaults;
    const auto *source = props ? dynamic_cast<const DesktopPropsT *>(props.get()) : &defaults;
    if (source == nullptr) {
      // Props made before this descriptor (Fabric's shared defaults): start from them.
      DesktopPropsT upgraded{static_cast<const BaseProps &>(*props)};
      return std::make_shared<const DesktopPropsT>(context, upgraded, rawProps);
    }
    return std::make_shared<const DesktopPropsT>(context, *source, rawProps);
  }

  std::shared_ptr<facebook::react::ShadowNode> createShadowNode(
      const facebook::react::ShadowNodeFragment &fragment,
      const facebook::react::ShadowNodeFamily::Shared &family) const override {
    auto node = Base::createShadowNode(fragment, family);
    if constexpr (kKeepsDrawnChildren) {
      keepDrawnChildren(*node);
    }
    return node;
  }

  std::shared_ptr<facebook::react::ShadowNode> cloneShadowNode(
      const facebook::react::ShadowNode &sourceShadowNode,
      const facebook::react::ShadowNodeFragment &fragment) const override {
    auto node = Base::cloneShadowNode(sourceShadowNode, fragment);
    if constexpr (kKeepsDrawnChildren) {
      keepDrawnChildren(*node);
    }
    return node;
  }

  void appendChild(
      const std::shared_ptr<const facebook::react::ShadowNode> &parentShadowNode,
      const std::shared_ptr<const facebook::react::ShadowNode> &childShadowNode) const override {
    Base::appendChild(parentShadowNode, childShadowNode);
    if constexpr (kKeepsDrawnChildren) {
      // Appended before the parent is sealed, as ConcreteComponentDescriptor::appendChild appends.
      keepDrawnChildrenAfterAppend(const_cast<facebook::react::ShadowNode &>(*parentShadowNode), *childShadowNode);
    }
  }

 private:
  static constexpr bool kKeepsDrawnChildren =
      kDrawnViewsKeepChildren && std::is_same_v<ShadowNodeT, facebook::react::ViewShadowNode>;

  // The parser records the keys a props class reads the first time it is prepared, so it has to
  // be prepared for DesktopPropsT before ConcreteComponentDescriptor prepares it for the base
  // props, whose keys are a subset and add nothing once the parser is ready.
  static facebook::react::RawPropsParser preparedParser() {
    facebook::react::RawPropsParser parser;
    parser.template prepare<DesktopPropsT>();
    return parser;
  }
};

using DesktopViewComponentDescriptor =
    DesktopPropsComponentDescriptor<facebook::react::ViewShadowNode, DesktopViewProps>;
// The scroll view pads its content by its scrollers' gutter (scrollers.h).
using DesktopScrollViewComponentDescriptor =
    DesktopPropsComponentDescriptor<DesktopScrollViewShadowNode, DesktopScrollViewProps>;

// Implemented by a backend that maps desktop props onto its toolkit (key-view loop, Tab order).
class DesktopPropsSink {
 public:
  virtual ~DesktopPropsSink() = default;
  virtual void updateDesktopProps(SurfaceId surfaceId, Tag tag, const DesktopProps &props) = 0;
};

} // namespace ngn
