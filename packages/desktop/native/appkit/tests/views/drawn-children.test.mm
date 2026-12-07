// A drawn view with its children mounted under it (ngn/drawn-children.h): AppKit finds a child that
// overflows it where it is drawn, and VoiceOver reads the children as if they were its parent's.
#include "mounted-views.h"

#include <doctest/doctest.h>

using namespace facebook::react;
using ngn::testing::MountedViews;
using ngn::testing::viewProps;

namespace {

// A row at (10, 0), 200 by 24, whose child sits 30 points down, past its bottom edge.
struct OverflowingRow {
  MountedViews m;
  ShadowView row;

  explicit OverflowingRow(folly::dynamic rowProps) {
    row = MountedViews::shadow(2, "View", viewProps(std::move(rowProps)));
    row.layoutMetrics.overflowInset = {.left = 0, .top = 0, .right = 0, .bottom = -30};
    m.add(row);
    auto child = MountedViews::shadow(3, "View", viewProps(folly::dynamic::object("tabIndex", 0)), 30);
    child.layoutMetrics.frame.origin.x = 0;
    m.add(child, 2);
  }

  // The view AppKit finds at a point of the content view.
  NSView *hit(NSPoint point) const {
    NSView *content = m.window.contentView;
    return [content hitTest:[content convertPoint:point toView:content.superview]];
  }
};

} // namespace

TEST_CASE("A child drawn past its drawn parent's edge is hit there, as the core hits it") {
  OverflowingRow r(folly::dynamic::object("backgroundColor", 0xff3366ff));
  // Inside the child, below the row.
  CHECK((r.hit(NSMakePoint(20, 40)) == r.m.view(3)));
  // Inside the row.
  CHECK((r.hit(NSMakePoint(20, 10)) == r.m.view(2)));
  // Past both: the root view under them.
  CHECK((r.hit(NSMakePoint(300, 40)) == r.m.view(MountedViews::kSurface)));
}

TEST_CASE("A parent that clips its content, or whose children all fit, is not searched outside itself") {
  OverflowingRow clipped(folly::dynamic::object("backgroundColor", 0xff3366ff)("overflow", "hidden"));
  CHECK((clipped.hit(NSMakePoint(20, 40)) == clipped.m.view(MountedViews::kSurface)));

  OverflowingRow fitting(folly::dynamic::object("backgroundColor", 0xff3366ff));
  auto row = fitting.row;
  row.layoutMetrics.overflowInset = {};
  fitting.m.mount({ShadowViewMutation::UpdateMutation(fitting.row, row, MountedViews::kSurface)});
  CHECK((fitting.hit(NSMakePoint(20, 40)) == fitting.m.view(MountedViews::kSurface)));
}

TEST_CASE("A hidden parent hides the child that overflows it from a hit test too") {
  OverflowingRow r(folly::dynamic::object("backgroundColor", 0xff3366ff));
  r.m.view(2).hidden = YES;
  CHECK((r.hit(NSMakePoint(20, 40)) == r.m.view(MountedViews::kSurface)));
}

TEST_CASE("VoiceOver reads the children of a drawn row as its parent's own") {
  MountedViews m;
  m.add(MountedViews::shadow(2, "View", viewProps(folly::dynamic::object())));
  m.add(MountedViews::shadow(3, "View", viewProps(folly::dynamic::object("backgroundColor", 0xff3366ff))), 2);
  m.add(MountedViews::shadow(4, "View", viewProps(folly::dynamic::object("accessibilityLabel", "First"))), 3);
  m.add(MountedViews::shadow(5, "View", viewProps(folly::dynamic::object("accessibilityLabel", "Second"))), 3);
  NSArray *children = NSAccessibilityUnignoredChildren(m.view(2).accessibilityChildren);
  CHECK([children containsObject:m.view(4)]);
  CHECK([children containsObject:m.view(5)]);
  CHECK_FALSE([children containsObject:m.view(3)]);
}
