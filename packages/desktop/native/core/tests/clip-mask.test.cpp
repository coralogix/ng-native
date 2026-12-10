// CSS's clip-path and mask on a view, as the engine commits them (`experimental_clipPath` and
// `experimental_maskImage` with its placing): read into the desktop props, settled into a path in
// the border box as Chrome settles each shape, and drawn as the alpha a layer mask shows.
#include "ngn/desktop-view-props.h"
#include "ngn/view-box.h"
#include "svg-recorder.h"

#include <doctest/doctest.h>

using namespace facebook::react;
using folly::dynamic;

namespace {

ngn::DesktopProps parsed(dynamic raw) {
  auto context = std::make_shared<const ContextContainer>();
  ngn::DesktopViewComponentDescriptor descriptor{{{}, context, nullptr}};
  PropsParserContext parserContext{1, *context};
  return ngn::desktopProps(*descriptor.cloneProps(parserContext, nullptr, RawProps(std::move(raw))));
}

// The box a shape's path fills, in a 20 by 10 box unless said otherwise.
ngn::SvgRect shapeBounds(dynamic shape, double width = 20, double height = 10) {
  auto clip = ngn::clipShape(shape, width, height);
  REQUIRE(clip.has_value());
  return clip->path.bounds().value();
}

void checkRect(const ngn::SvgRect &rect, double x, double y, double w, double h) {
  CHECK(rect.x == doctest::Approx(x));
  CHECK(rect.y == doctest::Approx(y));
  CHECK(rect.width == doctest::Approx(w));
  CHECK(rect.height == doctest::Approx(h));
}

dynamic pair(dynamic a, dynamic b) {
  return dynamic::array(std::move(a), std::move(b));
}

const dynamic kCutOut = dynamic::array(dynamic::object("type", "radial-gradient")("shape", "circle")(
    "size", dynamic::object("x", 9)("y", 9))("position", dynamic::object("left", "100%")("top", "100%"))(
    "colorStops",
    dynamic::array(
        dynamic::object("color", 0x00000000)("position", 8), dynamic::object("color", 0xff000000)("position", 8.5))));

} // namespace

TEST_CASE("a clip path and a mask are read into the desktop props, and keep the view from flattening") {
  auto props = parsed(dynamic::object("experimental_clipPath", dynamic::object("circle", 5)("at", pair("100%", "100%")))(
      "experimental_maskImage", kCutOut)("experimental_maskRepeat", dynamic::array(dynamic::object("x", "no-repeat")("y", "no-repeat"))));
  CHECK(props.clipPath["circle"] == 5);
  REQUIRE(props.maskImage.size() == 1);
  CHECK(std::holds_alternative<RadialGradient>(props.maskImage[0]));
  REQUIRE(props.maskRepeat.size() == 1);
  CHECK(props.maskRepeat[0].x == BackgroundRepeatStyle::NoRepeat);
  CHECK(ngn::formsStackingContext(props));

  auto none = parsed(dynamic::object("experimental_clipPath", nullptr)("experimental_maskImage", dynamic::array()));
  CHECK(none.clipPath.isNull());
  CHECK(none.maskImage.empty());
  CHECK_FALSE(ngn::formsStackingContext(none));
}

TEST_CASE("a circle's radius and centre are settled against the box") {
  checkRect(shapeBounds(dynamic::object("circle", 5)("at", pair("100%", "100%"))), 15, 5, 10, 10);
  // The nearest side, and the farthest, of all four.
  checkRect(shapeBounds(dynamic::object("circle", "closest-side")("at", pair("50%", "50%"))), 5, 0, 10, 10);
  checkRect(shapeBounds(dynamic::object("circle", "farthest-side")("at", pair(4, "50%"))), -12, -11, 32, 32);
  // A percentage of the diagonal over the square root of 2: 50% of a 30 by 40 box is 17.68 (25 times root 2).
  checkRect(shapeBounds(dynamic::object("circle", "50%")("at", pair(0, 0)), 30, 40), -17.6777, -17.6777, 35.3553, 35.3553);
}

TEST_CASE("an ellipse's radii are each against their own side, and a centre can be a share less points") {
  checkRect(shapeBounds(dynamic::object("ellipse", pair(2, "50%"))("at", pair(pair(100, -4), "90%"))), 14, 4, 4, 10);
  checkRect(shapeBounds(dynamic::object("ellipse", pair("closest-side", "farthest-side"))("at", pair(5, 3))), 0, -4, 10, 14);
}

TEST_CASE("an inset is the box brought in at each side, rounded at its corners") {
  checkRect(shapeBounds(dynamic::object("inset", dynamic::array(1, 2, 3, 4))), 4, 1, 14, 6);
  checkRect(shapeBounds(dynamic::object("inset", dynamic::array("10%", "10%", "10%", "10%"))), 2, 1, 16, 8);
  auto rounded = ngn::clipShape(
      dynamic::object("inset", dynamic::array(0, 0, 0, 0))(
          "round", dynamic::array(pair(4, 4), pair(0, 0), pair(4, 4), pair(0, 0))),
      20,
      10);
  REQUIRE(rounded.has_value());
  // `round 4px 0`: the top left and the bottom right.
  CHECK(Recorder::path(rounded->path) == "M4,0L20,0L20,6C16,10L0,10L0,4C4,0Z");
  // Insets that meet leave nothing.
  checkRect(shapeBounds(dynamic::object("inset", dynamic::array("60%", 0, "60%", 0))), 0, 6, 20, 0);
}

TEST_CASE("a polygon is its points, by its fill rule") {
  auto polygon = ngn::clipShape(
      dynamic::object("polygon", dynamic::array(pair(0, 0), pair("100%", 0), pair("50%", pair(100, -4))))("evenOdd", true), 20, 10);
  REQUIRE(polygon.has_value());
  CHECK(Recorder::path(polygon->path) == "M0,0L20,0L10,6Z");
  CHECK(polygon->evenOdd);
  CHECK_FALSE(ngn::clipShape(dynamic::object("polygon", dynamic::array(pair(0, 0))), 20, 10)->evenOdd);
}

TEST_CASE("no clip for null or a value that is no shape") {
  CHECK_FALSE(ngn::clipShape(nullptr, 20, 10).has_value());
  CHECK_FALSE(ngn::clipShape(dynamic::object("square", 4), 20, 10).has_value());
}

TEST_CASE("a mask draws its layers' alpha in the clip path, and a shape alone is filled") {
  auto props = parsed(dynamic::object("experimental_maskImage", kCutOut)(
      "experimental_maskRepeat", dynamic::array(dynamic::object("x", "no-repeat")("y", "no-repeat"))));
  ngn::SvgRect box{0, 0, 20, 10};
  auto layers = ngn::imageLayers(props.maskImage, props.maskSize, props.maskPosition, props.maskRepeat, box, box);
  REQUIRE(layers.size() == 1);
  // One tile, the border box, placed in it from its top left.
  REQUIRE(layers[0].tiles.size() == 1);
  checkRect(layers[0].tiles[0], 0, 0, 20, 10);

  auto circle = ngn::clipShape(dynamic::object("circle", 5)("at", pair("50%", "50%")), 20, 10);
  Recorder masked;
  ngn::drawClipMask(std::nullopt, circle, layers, masked);
  REQUIRE(masked.calls.size() == 4);
  CHECK(masked.calls[0] == "save");
  CHECK(masked.calls[1].rfind("clip ", 0) == 0);
  CHECK(masked.calls[2].rfind("fill M0,0", 0) == 0);
  CHECK(masked.calls[2].find("radial(") != std::string::npos);
  CHECK(masked.calls[3] == "restore");

  Recorder shapeOnly;
  ngn::drawClipMask(ngn::SvgPath{}, circle, {}, shapeOnly);
  REQUIRE(shapeOnly.calls.size() == 4);
  CHECK(shapeOnly.calls[1].rfind("clip ", 0) == 0);
  CHECK(shapeOnly.calls[2].rfind("fill M", 0) == 0);
  CHECK(shapeOnly.calls[2].find("#ff000000") != std::string::npos);
}
