// `overflow: hidden` clips what a view's AppKit subviews draw, not only its layers: since the
// macOS 14 SDK an NSView does not clip drawing to its bounds unless clipsToBounds says so.
#include "mounted-views.h"

#include <doctest/doctest.h>

using ngn::testing::MountedViews;
using ngn::testing::viewProps;

TEST_CASE("A view clips to its bounds while its overflow is hidden, and stops when it is visible again") {
  MountedViews mounted;
  auto view = MountedViews::shadow(5, "View", viewProps(folly::dynamic::object("overflow", "hidden")));
  mounted.add(view);
  NSView *native = mounted.view(5);
  REQUIRE((native != nil));
  CHECK(native.clipsToBounds);
  CHECK(native.layer.masksToBounds);

  mounted.update(view, viewProps(folly::dynamic::object()));
  CHECK_FALSE(native.clipsToBounds);
  CHECK_FALSE(native.layer.masksToBounds);
}
