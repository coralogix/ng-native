// Where Fabric mounts a drawn View's children (ngn/drawn-children.h): under the View on macOS,
// unless that would change the order things draw in, and beside it, as React Native does, on Linux.
#include "ngn/desktop-view-props.h"
#include "ngn/drawn-children.h"

#include <doctest/doctest.h>
#include <react/renderer/components/root/RootComponentDescriptor.h>
#include <react/renderer/mounting/Differentiator.h>

#include <map>

using namespace facebook::react;
using folly::dynamic;

namespace {

using Nodes = std::vector<std::shared_ptr<const ShadowNode>>;

struct Tree {
  std::shared_ptr<const ContextContainer> context = std::make_shared<const ContextContainer>();
  ngn::DesktopViewComponentDescriptor views{{{}, context, nullptr}};
  RootComponentDescriptor roots{{{}, context, nullptr}};
  PropsParserContext parserContext{1, *context};

  // A View made and then given its children, as the engine commits a new one.
  std::shared_ptr<const ShadowNode> view(Tag tag, const dynamic &raw, const Nodes &children = {}) {
    auto props = views.cloneProps(parserContext, nullptr, RawProps(raw));
    auto family = views.createFamily({.tag = tag, .surfaceId = 1, .instanceHandle = nullptr});
    std::shared_ptr<const ShadowNode> node = views.createShadowNode(ShadowNodeFragment{.props = props}, family);
    for (const auto &child : children) {
      views.appendChild(node, child);
    }
    return node;
  }

  std::shared_ptr<const ShadowNode> root(const Nodes &children) {
    auto family = roots.createFamily({.tag = 1, .surfaceId = 1, .instanceHandle = nullptr});
    return roots.createShadowNode(
        ShadowNodeFragment{
            .props = RootShadowNode::defaultSharedProps(),
            .children = std::make_shared<const Nodes>(children)},
        family);
  }

  // Each inserted view's parent, mounting `children` under an empty root.
  std::map<Tag, Tag> parents(const Nodes &children) {
    auto mutations = calculateShadowViewMutations(*root({}), *root(children));
    std::map<Tag, Tag> found;
    for (const auto &mutation : mutations) {
      if (mutation.type == ShadowViewMutation::Insert) {
        found[mutation.newChildShadowView.tag] = mutation.parentTag;
      }
    }
    return found;
  }
};

dynamic drawn() {
  return dynamic::object("backgroundColor", 0xff3366ff);
}

dynamic drawn(const dynamic &extra) {
  auto raw = drawn();
  raw.update(extra);
  return raw;
}

bool keeps(const ShadowNode &node) {
  return node.getTraits().check(ShadowNodeTraits::Trait::FormsStackingContext);
}

} // namespace

TEST_CASE("a row that draws a background is mounted with its children under it on macOS") {
  Tree t;
  auto row = t.view(3, drawn(), {t.view(4, drawn()), t.view(5, drawn())});
  auto parents = t.parents({t.view(2, dynamic::object(), {row})});
  CHECK(parents[3] == 1);
  if (ngn::kDrawnViewsKeepChildren) {
    CHECK(keeps(*row));
    CHECK(parents[4] == 3);
    CHECK(parents[5] == 3);
  } else {
    CHECK_FALSE(keeps(*row));
    CHECK(parents[4] == 1);
    CHECK(parents[5] == 1);
  }
}

TEST_CASE("a border, a shadow or a test ID is drawn too, and a plain View is still flattened away") {
  Tree t;
  std::vector<dynamic> mounted{
      dynamic::object("borderWidth", 1)("borderColor", 0xff000000),
      dynamic::object("boxShadow", dynamic::array(dynamic::object("offsetX", 0)("offsetY", 2)("blurRadius", 4)("color", 0x40000000))),
      dynamic::object("testID", "row"),
  };
  for (const auto &raw : mounted) {
    CAPTURE(raw.items().begin()->first.asString());
    auto node = t.view(3, raw, {t.view(4, drawn())});
    REQUIRE(node->getTraits().check(ShadowNodeTraits::Trait::FormsView));
    CHECK(keeps(*node) == ngn::kDrawnViewsKeepChildren);
  }
  // Nothing to draw: Fabric mounts neither it nor a place for its children.
  auto plain = t.view(3, dynamic::object(), {t.view(4, drawn())});
  CHECK_FALSE(plain->getTraits().check(ShadowNodeTraits::Trait::FormsView));
  CHECK_FALSE(keeps(*plain));
}

TEST_CASE("a drawn view's children are flattened as before when one would draw past its later siblings") {
  if (!ngn::kDrawnViewsKeepChildren) {
    return;
  }
  Tree t;
  dynamic raised = dynamic::object("position", "relative")("zIndex", 2);

  // A child with a z-index is ordered across the whole list, over the rows after its own.
  auto row = t.view(3, drawn(), {t.view(4, drawn(raised)), t.view(5, drawn())});
  CHECK_FALSE(keeps(*row));
  auto parents = t.parents({t.view(2, dynamic::object(), {row, t.view(6, drawn())})});
  CHECK(parents[4] == 1);

  // So is one under a plain View, which is flattened into the row with it.
  auto wrapped = t.view(3, drawn(), {t.view(7, dynamic::object(), {t.view(4, drawn(raised))})});
  CHECK_FALSE(keeps(*wrapped));

  // But not one under a child that keeps its own children: it is ordered among them.
  auto contained = t.view(3, drawn(), {t.view(7, dynamic::object("opacity", 0.5), {t.view(4, drawn(raised))})});
  CHECK(keeps(*contained));

  // A positioned child of a static view draws after every static view, as in CSS.
  dynamic offset = dynamic::object("position", "relative");
  CHECK_FALSE(keeps(*t.view(3, drawn(dynamic(dynamic::object("position", "static"))), {t.view(4, drawn(offset))})));
  // Under a positioned view it draws straight after it either way.
  CHECK(keeps(*t.view(3, drawn(offset), {t.view(4, drawn(offset))})));
  CHECK(keeps(*t.view(3, drawn(offset), {t.view(4, drawn(dynamic(dynamic::object("position", "static"))))})));

  // A hidden child is not mounted at all.
  dynamic hidden = raised;
  hidden["display"] = "none";
  CHECK(keeps(*t.view(3, drawn(), {t.view(4, drawn(hidden))})));
}

TEST_CASE("a drawn view follows its children as they change") {
  if (!ngn::kDrawnViewsKeepChildren) {
    return;
  }
  Tree t;
  auto child = t.view(4, drawn());
  auto row = t.view(3, drawn(), {child});
  REQUIRE(keeps(*row));

  // A child with a z-index appended later.
  t.views.appendChild(row, t.view(5, drawn(dynamic(dynamic::object("position", "relative")("zIndex", 1)))));
  CHECK_FALSE(keeps(*row));

  // A clone with the plain child alone keeps them again, and one given a raised child does not.
  auto children = [](const std::shared_ptr<const ShadowNode> &only) {
    return std::make_shared<const Nodes>(Nodes{only});
  };
  auto calm = t.views.cloneShadowNode(*row, {.children = children(child)});
  CHECK(keeps(*calm));
  auto raisedProps = t.views.cloneProps(t.parserContext, child->getProps(), RawProps(dynamic::object("position", "relative")("zIndex", 3)));
  auto raisedChild = t.views.cloneShadowNode(*child, {.props = raisedProps});
  auto raisedRow = t.views.cloneShadowNode(*calm, {.children = children(raisedChild)});
  CHECK_FALSE(keeps(*raisedRow));

  // A clone whose own props stop drawing is flattened away again, with no stacking context of ours.
  auto bare = t.views.cloneProps(t.parserContext, calm->getProps(), RawProps(dynamic::object("backgroundColor", nullptr)));
  auto unpainted = t.views.cloneShadowNode(*calm, {.props = bare});
  CHECK_FALSE(unpainted->getTraits().check(ShadowNodeTraits::Trait::FormsView));
  CHECK_FALSE(keeps(*unpainted));
}

TEST_CASE("a view that forms a stacking context of its own is left as React Native made it") {
  Tree t;
  // An opacity forms one, and the child's z-index stays inside it, as it always has.
  auto faded = t.view(3, drawn(dynamic(dynamic::object("opacity", 0.5))), {t.view(4, drawn(dynamic(dynamic::object("position", "relative")("zIndex", 2))))});
  CHECK(keeps(*faded));
  // A clone of it loses the opacity, and with the raised child it is flattened.
  auto props = t.views.cloneProps(t.parserContext, faded->getProps(), RawProps(dynamic::object("opacity", 1)));
  CHECK_FALSE(keeps(*t.views.cloneShadowNode(*faded, {.props = props})));

  if (!ngn::kDrawnViewsKeepChildren) {
    return;
  }
  // A row this host kept the children of, cloned with an opacity and given its children afresh, as
  // the engine clones one: the stacking context is the opacity's, and a raised child leaves it.
  auto row = t.view(5, drawn(), {t.view(6, drawn())});
  REQUIRE(keeps(*row));
  auto fadedProps = t.views.cloneProps(t.parserContext, row->getProps(), RawProps(dynamic::object("opacity", 0.5)));
  std::shared_ptr<const ShadowNode> clone =
      t.views.cloneShadowNode(*row, {.props = fadedProps, .children = std::make_shared<const Nodes>()});
  t.views.appendChild(clone, t.view(7, drawn(dynamic(dynamic::object("position", "relative")("zIndex", 2)))));
  CHECK(keeps(*clone));
}

TEST_CASE("a row that stops keeping its children is mounted again with them beside it") {
  if (!ngn::kDrawnViewsKeepChildren) {
    return;
  }
  Tree t;
  auto list = [&](const dynamic &first) {
    return t.view(2, dynamic::object(), {t.view(3, drawn(), {t.view(4, drawn(first)), t.view(5, drawn())}), t.view(6, drawn())});
  };
  auto before = t.root({list(dynamic::object())});
  auto after = t.root({list(dynamic::object("position", "relative")("zIndex", 2))});
  // Where each view is after mounting the first tree, then the change.
  std::map<Tag, Tag> parents;
  for (const auto &mutations : {calculateShadowViewMutations(*t.root({}), *before), calculateShadowViewMutations(*before, *after)}) {
    for (const auto &mutation : mutations) {
      if (mutation.type == ShadowViewMutation::Insert) {
        parents[mutation.newChildShadowView.tag] = mutation.parentTag;
      } else if (mutation.type == ShadowViewMutation::Remove) {
        CHECK(parents[mutation.oldChildShadowView.tag] == mutation.parentTag);
        parents.erase(mutation.oldChildShadowView.tag);
      }
    }
  }
  CHECK(parents[3] == 1);
  CHECK(parents[4] == 1);
  CHECK(parents[5] == 1);
  CHECK(parents[6] == 1);
}
