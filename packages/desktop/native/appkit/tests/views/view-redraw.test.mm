// What a layout and a plain View ask AppKit to draw (host-view.mm): a view that only moved is not
// drawn again, and a plain View whose layer draws its box has no backing store to draw into.
#include "mounted-views.h"

#include <doctest/doctest.h>

using ngn::testing::MountedViews;
using ngn::testing::viewProps;

TEST_CASE("A view that only moves is not drawn again, and one whose size changes is") {
  MountedViews mounted;
  auto view = MountedViews::shadow(5, "View", viewProps(folly::dynamic::object("backgroundColor", 0xff3366ff)));
  mounted.add(view);
  NGNView *native = mounted.view(5);
  REQUIRE((native != nil));
  [native.layer displayIfNeeded];
  REQUIRE_FALSE(native.layer.needsDisplay);

  auto moved = view;
  moved.layoutMetrics.frame.origin.y = 40;
  mounted.mount({facebook::react::ShadowViewMutation::UpdateMutation(view, moved, MountedViews::kSurface)});
  CHECK(native.frame.origin.y == 40);
  CHECK_FALSE(native.layer.needsDisplay);

  auto resized = moved;
  resized.layoutMetrics.frame.size.height = 48;
  mounted.mount({facebook::react::ShadowViewMutation::UpdateMutation(moved, resized, MountedViews::kSurface)});
  CHECK(native.frame.size.height == 48);
  CHECK(native.layer.needsDisplay);
}

TEST_CASE("A plain View draws through its layer alone, until its box needs drawRect:") {
  MountedViews mounted;
  auto view = MountedViews::shadow(5, "View", viewProps(folly::dynamic::object("backgroundColor", 0xff3366ff)("borderRadius", 6)));
  mounted.add(view);
  NGNView *native = mounted.view(5);
  REQUIRE((native != nil));
  CHECK(native.wantsUpdateLayer);
  CHECK(native.layer.cornerRadius == 6);

  // A dashed border is drawn in drawRect: (ngn/view-box.h); without it the layer draws it all again.
  mounted.update(view, viewProps(folly::dynamic::object("borderWidth", 2)("borderStyle", "dashed")("borderColor", 0xff000000)));
  CHECK_FALSE(native.wantsUpdateLayer);
  mounted.update(view, viewProps(folly::dynamic::object("backgroundColor", 0xff3366ff)));
  CHECK(native.wantsUpdateLayer);
}

TEST_CASE("A paragraph keeps drawRect: for its text") {
  MountedViews mounted;
  mounted.add(MountedViews::shadow(5, "Paragraph", viewProps(folly::dynamic::object())));
  NGNView *native = mounted.view(5);
  REQUIRE((native != nil));
  CHECK_FALSE(native.wantsUpdateLayer);
}
