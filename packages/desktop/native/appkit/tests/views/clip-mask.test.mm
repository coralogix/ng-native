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

// A view 200 by 24 (MountedViews::shadow), its mask's alpha at a point in it, 0 to 255.
int alphaAt(CALayer *mask, double x, double y) {
  CGImageRef image = (__bridge CGImageRef)mask.contents;
  REQUIRE((image != nullptr));
  double scale = CGImageGetWidth(image) / mask.bounds.size.width;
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
