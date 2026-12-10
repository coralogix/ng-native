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
  auto layers = ngn::maskLayers(props, box);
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

TEST_CASE("radii that overlap in an inset are all scaled down together, as CSS scales a border's") {
  // `inset(0 round 100%)` in a 20 by 10 box: radii of 20 by 10, twice what each side has room
  // for, so all are halved into an ellipse that fills the box. React Native's per-corner limit
  // would leave no rounding at all.
  auto all = dynamic::array(pair("100%", "100%"), pair("100%", "100%"), pair("100%", "100%"), pair("100%", "100%"));
  auto ellipse = ngn::clipShape(dynamic::object("inset", dynamic::array(0, 0, 0, 0))("round", all), 20, 10);
  REQUIRE(ellipse.has_value());
  CHECK(Recorder::path(ellipse->path).find('L') == std::string::npos);
  checkRect(ellipse->path.bounds().value(), 0, 0, 20, 10);
  // `inset(13px round 50%)` in an 80 point square: radii of 40 on a 54 point square, a circle.
  auto half = dynamic::array(pair("50%", "50%"), pair("50%", "50%"), pair("50%", "50%"), pair("50%", "50%"));
  auto circle = ngn::clipShape(dynamic::object("inset", dynamic::array(13, 13, 13, 13))("round", half), 80, 80);
  REQUIRE(circle.has_value());
  CHECK(Recorder::path(circle->path).find('L') == std::string::npos);
  // Radii of 4 by 8 in a 20 by 10 box overflow its height alone, so all are scaled by 10/16, to 2.5
  // by 5: the sides are all curve, and the top and the bottom keep their lines.
  auto tall = dynamic::array(pair(4, 8), pair(4, 8), pair(4, 8), pair(4, 8));
  auto flat = ngn::clipShape(dynamic::object("inset", dynamic::array(0, 0, 0, 0))("round", tall), 20, 10);
  REQUIRE(flat.has_value());
  CHECK(Recorder::path(flat->path).rfind("M2.5,0L17.5,0C", 0) == 0);
  auto path = Recorder::path(flat->path);
  CHECK(std::count(path.begin(), path.end(), 'L') == 2);
}

TEST_CASE("a tile placed from the right or the bottom is placed there, past the top left React Native defaults to") {
  // What React Native's parser makes of `{ right: 2, bottom: 1 }`: the two keys on top of its
  // default `top: 0, left: 0`.
  BackgroundPosition position;
  position.right = ValueUnit(2, UnitType::Point);
  position.bottom = ValueUnit(1, UnitType::Percent);
  BackgroundSizeLengthPercentage size;
  size.x = ValueUnit(4, UnitType::Point);
  size.y = ValueUnit(4, UnitType::Point);
  BackgroundRepeat once;
  once.x = once.y = BackgroundRepeatStyle::NoRepeat;
  ngn::SvgRect box{0, 0, 20, 10};
  auto tiles = ngn::backgroundTiles(box, box, size, position, once);
  REQUIRE(tiles.size() == 1);
  checkRect(tiles[0], 14, 5.94, 4, 4);
}

TEST_CASE("a mask's size and position can be a share and points, as calc() writes them") {
  auto repeat = dynamic::array(dynamic::object("x", "no-repeat")("y", "no-repeat"));
  ngn::SvgRect box{0, 0, 20, 10};
  auto layersOf = [&](dynamic size, dynamic position) {
    auto props = parsed(dynamic::object("experimental_maskImage", kCutOut)("experimental_maskRepeat", repeat)(
        "experimental_maskSize", dynamic::array(std::move(size)))("experimental_maskPosition", dynamic::array(std::move(position))));
    return ngn::maskLayers(props, box);
  };
  // `12px 0 / calc(100% - 8px) 100%`: a tab's middle.
  auto middle = layersOf(dynamic::object("x", pair(100, -8))("y", "100%"), dynamic::object("left", 4)("top", 0));
  REQUIRE(middle.size() == 1);
  REQUIRE(middle[0].tiles.size() == 1);
  checkRect(middle[0].tiles[0], 4, 0, 12, 10);
  // `calc(100% - 2px) calc(50% + 1px)` of a 4 point tile: 2 from the right, 1 below the middle.
  auto corner = layersOf(dynamic::object("x", 4)("y", 4), dynamic::object("left", pair(100, -2))("top", pair(50, 1)));
  REQUIRE(corner.size() == 1);
  checkRect(corner[0].tiles[0], 14, 4, 4, 4);
  // `right calc(10% + 1px)` from the right: 10% of the free 16 and 1 more.
  auto right = layersOf(dynamic::object("x", 4)("y", 4), dynamic::object("right", pair(10, 1))("bottom", 0));
  checkRect(right[0].tiles[0], 13.4, 6, 4, 4);
  // A size calc() takes below nothing draws nothing.
  CHECK(layersOf(dynamic::object("x", pair(0, -2))("y", 4), dynamic::object("left", 0)("top", 0)).empty());
}
