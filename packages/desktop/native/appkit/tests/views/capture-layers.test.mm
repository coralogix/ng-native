// A capture (testing-capture.mm), as device tests' screenshot() takes one, shows what Core
// Animation draws for a mounted view and not only what its drawRect draws: a box shadow is a layer
// of its own under the view's children.
#import "../../testing-capture.h"

#include "mounted-views.h"

#include <doctest/doctest.h>

#include <string>

using namespace facebook::react;
using ngn::testing::MountedViews;
using ngn::testing::viewProps;

namespace {

ShadowView at(Tag tag, facebook::react::Rect frame, folly::dynamic props) {
  auto view = ngn::testing::shadowView(tag, "View", frame, viewProps(std::move(props)));
  view.surfaceId = MountedViews::kSurface;
  return view;
}

// The colour at a point, in the capture's points from its top left.
NSColor *colorAt(NSBitmapImageRep *rep, double width, double x, double y) {
  double scale = rep.pixelsWide / width;
  return [[rep colorAtX:static_cast<NSInteger>(x * scale) y:static_cast<NSInteger>(y * scale)]
      colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
}

} // namespace

TEST_CASE("A capture shows a view's box shadows: a blurred drop shadow, a ring and an inset shadow") {
  MountedViews mounted;
  constexpr int kWhite = static_cast<int>(0xFFFFFFFF);
  constexpr int kBlue = static_cast<int>(0xFF0000FF);
  constexpr int kRed = static_cast<int>(0xFFFF0000);
  // `box-shadow: 0 16px 36px rgba(0,0,0,0.4), 0 0 0 4px red` on a blue card on white.
  folly::dynamic shadows = folly::dynamic::array(
      folly::dynamic::object("offsetX", 0)("offsetY", 16)("blurRadius", 36)("color", 0x66000000),
      folly::dynamic::object("offsetX", 0)("offsetY", 0)("blurRadius", 0)("spreadDistance", 4)("color", kRed));
  mounted.add(at(2, {{0, 0}, {300, 300}}, folly::dynamic::object("backgroundColor", kWhite)));
  mounted.add(at(3, {{50, 50}, {100, 60}}, folly::dynamic::object("backgroundColor", kBlue)("boxShadow", shadows)), 2);
  // `box-shadow: inset 0 0 0 6px blue` on a white card.
  folly::dynamic inset = folly::dynamic::array(
      folly::dynamic::object("offsetX", 0)("offsetY", 0)("blurRadius", 0)("spreadDistance", 6)("color", kBlue)("inset", true));
  mounted.add(at(4, {{50, 200}, {100, 60}}, folly::dynamic::object("backgroundColor", kWhite)("boxShadow", inset)), 2);

  NSMutableArray<CALayer *> *before = [mounted.view(3).layer.sublayers mutableCopy];
  [before addObjectsFromArray:mounted.view(4).layer.sublayers];
  REQUIRE(before.count == 3);
  auto capture = ngn::appkit::makeWindowCapture([&] { return mounted.window; },
                                                [&](int64_t tag) -> NSView * { return mounted.view(tag); });
  std::string png;
  std::string error;
  bool done = false;
  capture->captureView(2, [&](std::string p, std::string e) {
    png = std::move(p);
    error = std::move(e);
    done = true;
  });
  for (int i = 0; i < 100 && !done; ++i) {
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.02, false);
  }
  REQUIRE(done);
  REQUIRE(error.empty());
  NSBitmapImageRep *rep = [NSBitmapImageRep imageRepWithData:[NSData dataWithBytes:png.data() length:png.size()]];
  REQUIRE((rep != nil));

  // The card itself, and white well away from it.
  CHECK([colorAt(rep, 300, 100, 80) blueComponent] > 0.9);
  CHECK([colorAt(rep, 300, 280, 280) greenComponent] > 0.99);
  // The ring, 2 points outside the card's left edge.
  // Red under the drop shadow's edge: the first shadow listed is drawn on top.
  NSColor *ring = colorAt(rep, 300, 48, 80);
  CHECK(ring.redComponent > 0.75);
  CHECK(ring.redComponent - ring.greenComponent > 0.5);
  // And no further than its 4 points.
  NSColor *past = colorAt(rep, 300, 44, 80);
  CHECK(past.redComponent - past.greenComponent < 0.05);
  // The drop shadow, 16 points down, at the edge of the box it is cast from: Core Animation draws
  // it there at about 0.8 of white, and a shadow drawn twice would be darker.
  NSColor *below = colorAt(rep, 300, 100, 126);
  CHECK(below.greenComponent < 0.9);
  CHECK(below.greenComponent > 0.78);
  // And blurred past the box it is cast from.
  CHECK([colorAt(rep, 300, 100, 140) greenComponent] < 0.97);
  // The inset shadow, inside the card's edge and not in its middle.
  CHECK([colorAt(rep, 300, 53, 230) blueComponent] > 0.9);
  CHECK([colorAt(rep, 300, 53, 230) greenComponent] < 0.3);
  CHECK([colorAt(rep, 300, 100, 230) greenComponent] > 0.99);
  // It falls down, as on screen: lighter as far above the card as that point is below it.
  CHECK([colorAt(rep, 300, 100, 34) greenComponent] > below.greenComponent + 0.1);

  // The view's layers are as they were: each shadow back on, and nothing added.
  CHECK(mounted.view(3).layer.sublayers.count == 2);
  CHECK(mounted.view(4).layer.sublayers.count == 1);
  for (CALayer *layer in before) {
    CHECK(layer.shadowOpacity == 1);
    CHECK(layer.sublayers.count == 0);
  }
}

TEST_CASE("A capture shows a box shadow the right way up, an inset one cast downward at the top edge") {
  MountedViews mounted;
  constexpr int kWhite = static_cast<int>(0xFFFFFFFF);
  constexpr int kBlue = static_cast<int>(0xFF0000FF);
  // `box-shadow: inset 0 6px 12px blue` on a white card: dark along the top edge and light along the
  // bottom. A shape that is the same both ways up would not show a picture drawn upside down.
  folly::dynamic inset = folly::dynamic::array(
      folly::dynamic::object("offsetX", 0)("offsetY", 6)("blurRadius", 12)("color", kBlue)("inset", true));
  mounted.add(at(2, {{0, 0}, {200, 160}}, folly::dynamic::object("backgroundColor", kWhite)));
  mounted.add(at(3, {{50, 50}, {100, 60}}, folly::dynamic::object("backgroundColor", kWhite)("boxShadow", inset)), 2);

  auto capture = ngn::appkit::makeWindowCapture([&] { return mounted.window; },
                                                [&](int64_t tag) -> NSView * { return mounted.view(tag); });
  std::string png;
  std::string error;
  bool done = false;
  capture->captureView(2, [&](std::string p, std::string e) {
    png = std::move(p);
    error = std::move(e);
    done = true;
  });
  for (int i = 0; i < 100 && !done; ++i) {
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.02, false);
  }
  REQUIRE(done);
  REQUIRE(error.empty());
  NSBitmapImageRep *rep = [NSBitmapImageRep imageRepWithData:[NSData dataWithBytes:png.data() length:png.size()]];
  REQUIRE((rep != nil));

  // The same distance inside the top and the bottom edge: the shadow falls on the top.
  double top = [colorAt(rep, 200, 100, 52) greenComponent];
  double bottom = [colorAt(rep, 200, 100, 107) greenComponent];
  CHECK(top < bottom - 0.2);
}
