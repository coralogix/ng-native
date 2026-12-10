// CSS's clip-path and mask on a view are its layer's mask, so they cut its box, its border and its
// children: a shape layer for a clip path alone, and the alpha of the clip path and the mask's
// gradients drawn into an image otherwise. Changed with the props, and gone when they are.
#include "mounted-views.h"

#include <doctest/doctest.h>

#import <QuartzCore/QuartzCore.h>

using folly::dynamic;
using ngn::testing::MountedViews;
using ngn::testing::viewProps;

namespace {

dynamic pair(dynamic a, dynamic b) {
  return dynamic::array(std::move(a), std::move(b));
}

// The scale a mask's image is drawn at: its pixels to a point.
double scaleOf(CALayer *mask) {
  CGImageRef image = (__bridge CGImageRef)mask.contents;
  REQUIRE((image != nullptr));
  return CGImageGetWidth(image) / mask.bounds.size.width;
}

// A view 200 by 24 (MountedViews::shadow), its mask's alpha at a point in it, 0 to 255.
int alphaAt(CALayer *mask, double x, double y) {
  CGImageRef image = (__bridge CGImageRef)mask.contents;
  double scale = scaleOf(mask);
  uint8_t pixel[4] = {};
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef context = CGBitmapContextCreate(pixel, 1, 1, 8, 4, space, kCGImageAlphaPremultipliedLast);
  CGColorSpaceRelease(space);
  // The one pixel at (x, y) from the top left, drawn at the context's origin.
  double height = CGImageGetHeight(image);
  CGContextDrawImage(
      context, CGRectMake(-std::floor(x * scale), std::floor(y * scale) + 1 - height, CGImageGetWidth(image), height), image);
  CGContextRelease(context);
  return pixel[3];
}

const dynamic kCutOut = dynamic::array(dynamic::object("type", "radial-gradient")("shape", "circle")(
    "size", dynamic::object("x", 9)("y", 9))("position", dynamic::object("left", "100%")("top", "100%"))(
    "colorStops",
    dynamic::array(
        dynamic::object("color", 0x00000000)("position", 8), dynamic::object("color", 0xff000000)("position", 8.5))));

// A mask shown up to `from` points along it and hidden from `to`.
auto hardStop(dynamic image, double from, double to) {
  image["colorStops"] = dynamic::array(
      dynamic::object("color", 0xff000000)("position", from), dynamic::object("color", 0x00000000)("position", to));
  return viewProps(dynamic::object("experimental_maskImage", dynamic::array(image))(
      "experimental_maskRepeat", dynamic::array(dynamic::object("x", "no-repeat")("y", "no-repeat"))));
}

} // namespace

TEST_CASE("a view's clip path is a shape layer mask in its bounds, and goes with the prop") {
  MountedViews m;
  auto clipped = MountedViews::shadow(
      2, "View", viewProps(dynamic::object("experimental_clipPath", dynamic::object("circle", 5)("at", pair("100%", "100%")))));
  m.add(clipped);
  NGNView *view = m.view(2);
  auto *shape = (CAShapeLayer *)view.layer.mask;
  REQUIRE([shape isKindOfClass:CAShapeLayer.class]);
  CGRect bounds = CGPathGetBoundingBox(shape.path);
  CHECK(bounds.origin.x == doctest::Approx(195));
  CHECK(bounds.origin.y == doctest::Approx(19));
  CHECK(bounds.size.width == doctest::Approx(10));

  m.update(clipped, viewProps(dynamic::object("experimental_clipPath", dynamic::object("polygon", dynamic::array(pair(0, 0), pair(10, 0), pair(0, 10)))("evenOdd", true))));
  shape = (CAShapeLayer *)view.layer.mask;
  REQUIRE([shape isKindOfClass:CAShapeLayer.class]);
  CHECK([shape.fillRule isEqualToString:kCAFillRuleEvenOdd]);
  CHECK(CGPathGetBoundingBox(shape.path).size.width == doctest::Approx(10));

  m.update(clipped, viewProps(dynamic::object("experimental_clipPath", nullptr)));
  CHECK((view.layer.mask == nil));
}

TEST_CASE("a view's mask is the alpha of its gradients, cut to its clip path, and goes with the prop") {
  MountedViews m;
  auto masked = MountedViews::shadow(
      2,
      "View",
      viewProps(dynamic::object("experimental_maskImage", kCutOut)(
          "experimental_maskRepeat", dynamic::array(dynamic::object("x", "no-repeat")("y", "no-repeat")))));
  m.add(masked);
  NGNView *view = m.view(2);
  CALayer *mask = view.layer.mask;
  REQUIRE((mask != nil));
  // Shown away from the corner, cut out within 8 points of it.
  CHECK(alphaAt(mask, 100, 12) == 255);
  CHECK(alphaAt(mask, 196, 20) == 0);
  CHECK(alphaAt(mask, 190, 15) == 255);

  // The mask alone changed: the cut-out moves to the top left.
  dynamic moved = kCutOut;
  moved[0]["position"] = dynamic::object("left", "0%")("top", "0%");
  m.update(
      masked,
      viewProps(dynamic::object("experimental_maskImage", moved)(
          "experimental_maskRepeat", dynamic::array(dynamic::object("x", "no-repeat")("y", "no-repeat")))));
  mask = view.layer.mask;
  CHECK(alphaAt(mask, 196, 20) == 255);
  CHECK(alphaAt(mask, 4, 4) == 0);

  // With a clip path too: nothing outside it shows, whatever the gradient.
  m.update(
      masked,
      viewProps(dynamic::object("experimental_maskImage", kCutOut)(
          "experimental_maskRepeat", dynamic::array(dynamic::object("x", "no-repeat")("y", "no-repeat")))(
          "experimental_clipPath", dynamic::object("inset", dynamic::array(0, 0, 0, "50%")))));
  mask = view.layer.mask;
  CHECK(alphaAt(mask, 50, 12) == 0);
  CHECK(alphaAt(mask, 150, 12) == 255);

  m.update(masked, viewProps(dynamic::object("experimental_maskImage", dynamic::array())));
  CHECK((view.layer.mask == nil));
}

TEST_CASE("a mask's hard stop is antialiased over the pixel it crosses, where it is") {
  // The pixel the edge crosses is as opaque as the part of it before the edge, not all or
  // nothing as Core Graphics draws stops at one place or under a pixel apart.
  // The edge is 10.25 points along: two stops there, or either side of it a quarter point apart.
  auto check = [](const auto &props) {
    MountedViews m;
    m.add(MountedViews::shadow(2, "View", props));
    CALayer *mask = m.view(2).layer.mask;
    REQUIRE((mask != nil));
    double scale = scaleOf(mask), edge = 10.25 * scale, crossed = std::floor(edge);
    auto at = [&](double pixel) { return alphaAt(mask, (pixel + 0.5) / scale, 12); };
    CHECK(at(crossed - 1) == 255);
    CHECK(std::abs(at(crossed) - 255 * (edge - crossed)) <= 16);
    CHECK(at(crossed + 1) == 0);
  };
  dynamic linear = dynamic::object("type", "linear-gradient")("direction", dynamic::object("type", "angle")("value", 90));
  dynamic radial = dynamic::object("type", "radial-gradient")("shape", "circle")("size", dynamic::object("x", 100)("y", 100))(
      "position", dynamic::object("left", 0)("top", "50%"));
  for (const auto &image : {linear, radial}) {
    check(hardStop(image, 10.25, 10.25));
    check(hardStop(image, 10.125, 10.375));
  }
}
