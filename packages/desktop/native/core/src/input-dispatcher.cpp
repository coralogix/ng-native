#include "ngn/input-dispatcher.h"

#include "ngn/gestures.h"

#include "ngn/app-menus.h"
#include "ngn/file-system.h"

#include <unordered_map>
#include <unordered_set>

#include <react/renderer/components/view/TouchEventEmitter.h>
#include <react/renderer/components/view/ViewProps.h>

using namespace facebook::react;

namespace ngn {

namespace {

std::shared_ptr<const TouchEventEmitter> touchEmitter(const ViewTree::Node &node) {
  return std::dynamic_pointer_cast<const TouchEventEmitter>(node.view.eventEmitter);
}

} // namespace

Cursor cursorFor(const ViewTree &tree, const std::vector<Tag> &chain) {
  for (size_t i = chain.size(); i-- > 0;) {
    const auto *node = tree.find(chain[i]);
    if (node == nullptr || !node->view.props) {
      continue;
    }
    if (auto cursor = desktopProps(*node->view.props).cursor) {
      return *cursor;
    }
    auto props = std::dynamic_pointer_cast<const ViewProps>(node->view.props);
    if (props && props->cursor != Cursor::Auto) {
      return props->cursor;
    }
    if (std::string_view(node->view.componentName) == "TextInput") {
      return Cursor::Text;
    }
  }
  return Cursor::Auto;
}

InputDispatcher::InputDispatcher(const ViewTree &tree) : tree_(tree) {}

void InputDispatcher::addContainer(ContainerId container, SurfaceId surfaceId, Tag rootTag) {
  containers_[container] = {surfaceId, rootTag};
}

void InputDispatcher::removeContainer(ContainerId container) {
  // Cancelled while the container is still there to say where the press was.
  if (press_ && press_->container == container) {
    PointerInput at;
    at.container = container;
    at.point = press_->start;
    sendTouch(TouchPhase::Cancel, lastInput_ && containers_.contains(lastInput_->container) ? *lastInput_ : at);
    press_.reset();
  }
  if (gesturePress_ == container) {
    cancelGesturePress();
  }
  containers_.erase(container);
}

const std::vector<Tag> &InputDispatcher::hovered(SurfaceId surfaceId) const {
  static const std::vector<Tag> none;
  auto it = hovered_.find(surfaceId);
  return it == hovered_.end() ? none : it->second;
}

void InputDispatcher::pointerDown(const PointerInput &input) {
  auto container = containers_.find(input.container);
  if (container == containers_.end()) {
    return;
  }
  auto chain = tree_.hitTest(container->second.root, input.point);
  updateHover(container->second, chain, input);
  if (chain.empty()) {
    return;
  }
  draggingOut_ = false;
  press_ = Press{input.container, chain.back(), input.clickCount, input.point};
  lastInput_ = input;
  sendTouch(TouchPhase::Start, input);
  if (gestures_) {
    gesturePress_ = input.container;
    // The DOM's `buttons` bits (1 primary, 2 secondary, 4 middle) as the button pressed.
    gestureButton_ = input.buttons & 1 ? 0 : input.buttons & 2 ? 2 : input.buttons & 4 ? 1 : 0;
    gestures_->pointerDown(container->second.surfaceId, chain, gesturePointer(container->second, input));
  }
}

void InputDispatcher::pointerMove(const PointerInput &input) {
  auto container = containers_.find(input.container);
  if (container == containers_.end()) {
    return;
  }
  if (draggingOut_) {
    return;
  }
  auto chain = tree_.hitTest(container->second.root, input.point);
  updateHover(container->second, chain, input);
  if (press_) {
    // A drag out has the move, and the rest of the press.
    if (startDragOut(input)) {
      return;
    }
    lastInput_ = input;
    sendTouch(TouchPhase::Move, input);
  }
  if (gestures_) {
    // A press's moves go to the handlers it began on wherever it goes; the pointer's others hover.
    auto pointer = gesturePointer(container->second, input);
    if (gesturePress_) {
      gestures_->pointerMove(pointer);
    } else {
      gestures_->hover(container->second.surfaceId, chain, pointer);
    }
  }
}

bool InputDispatcher::startDragOut(const PointerInput &input) {
  if (input.container != press_->container) {
    return false;
  }
  float dx = input.point.x - press_->start.x;
  float dy = input.point.y - press_->start.y;
  if (dx * dx + dy * dy < kDragThreshold * kDragThreshold) {
    return false;
  }
  auto container = containers_.find(press_->container);
  if (container == containers_.end()) {
    return false;
  }
  auto chain = tree_.chain(press_->target, container->second.root);
  for (auto it = chain.rbegin(); it != chain.rend(); ++it) {
    const auto *node = tree_.find(*it);
    if (node == nullptr || !node->view.props) {
      continue;
    }
    auto item = dragItemOf(desktopProps(*node->view.props).dragItem, viewFileAccess().get());
    if (!item) {
      continue;
    }
    sendTouch(TouchPhase::Cancel, input);
    press_.reset();
    cancelGesturePress();
    draggingOut_ = true;
    if (onDragOut) {
      onDragOut(*it, input, *item);
    }
    return true;
  }
  return false;
}

void InputDispatcher::pointerUp(const PointerInput &input) {
  draggingOut_ = false;
  if (gestures_ && gesturePress_) {
    gesturePress_.reset();
    auto container = containers_.find(input.container);
    if (container != containers_.end()) {
      gestures_->pointerUp(gesturePointer(container->second, input));
    }
    gestureButton_ = 0;
  }
  if (!press_) {
    return;
  }
  sendTouch(TouchPhase::End, input);
  auto press = *press_;
  press_.reset();
  // The DOM's dblclick comes as the second click of a run ends, on the view it pressed.
  auto container = containers_.find(press.container);
  if (press.clickCount == 2 && container != containers_.end() && tree_.find(press.target) != nullptr) {
    // The release may be over another container (a popover): its point, in the pressed one's.
    auto point = input.point;
    auto over = containers_.find(input.container);
    if (over != containers_.end() && over != container) {
      auto from = pageOrigin(over->second);
      auto to = pageOrigin(container->second);
      point = {point.x + from.x - to.x, point.y + from.y - to.y};
    }
    auto chain = tree_.chain(press.target, container->second.root);
    sendElementEvent(
        container->second, chain, &DesktopProps::onDoubleClick, "doubleClick", locationPayload(container->second, press.target, point));
  }
}

bool InputDispatcher::activate(SurfaceId surfaceId, Tag tag) {
  const auto *node = tree_.find(tag);
  if (press_ || node == nullptr) {
    return false;
  }
  auto holder = holderOf(surfaceId, tag);
  if (!holder) {
    return false;
  }
  auto origin = tree_.originIn(tag, containers_[*holder].root).value_or(Point{0, 0});
  const auto &size = node->view.layoutMetrics.frame.size;
  PointerInput input;
  input.container = *holder;
  input.point = {origin.x + size.width / 2, origin.y + size.height / 2};
  input.clickCount = 1;
  press_ = Press{*holder, tag, 1, input.point};
  sendTouch(TouchPhase::Start, input);
  sendTouch(TouchPhase::End, input);
  press_.reset();
  return true;
}

namespace {

std::string codeIn(const std::unordered_map<unsigned, std::string> &codes, unsigned keyCode) {
  auto it = codes.find(keyCode);
  return it == codes.end() ? std::string() : it->second;
}

} // namespace

std::string macKeyCode(unsigned keyCode) {
  static const std::unordered_map<unsigned, std::string> codes{
      {0, "KeyA"}, {1, "KeyS"}, {2, "KeyD"}, {3, "KeyF"}, {4, "KeyH"}, {5, "KeyG"}, {6, "KeyZ"}, {7, "KeyX"},
      {8, "KeyC"}, {9, "KeyV"}, {10, "IntlBackslash"}, {11, "KeyB"}, {12, "KeyQ"}, {13, "KeyW"}, {14, "KeyE"},
      {15, "KeyR"}, {16, "KeyY"}, {17, "KeyT"}, {18, "Digit1"}, {19, "Digit2"}, {20, "Digit3"}, {21, "Digit4"},
      {22, "Digit6"}, {23, "Digit5"}, {24, "Equal"}, {25, "Digit9"}, {26, "Digit7"}, {27, "Minus"}, {28, "Digit8"},
      {29, "Digit0"}, {30, "BracketRight"}, {31, "KeyO"}, {32, "KeyU"}, {33, "BracketLeft"}, {34, "KeyI"},
      {35, "KeyP"}, {36, "Enter"}, {37, "KeyL"}, {38, "KeyJ"}, {39, "Quote"}, {40, "KeyK"}, {41, "Semicolon"},
      {42, "Backslash"}, {43, "Comma"}, {44, "Slash"}, {45, "KeyN"}, {46, "KeyM"}, {47, "Period"}, {48, "Tab"},
      {49, "Space"}, {50, "Backquote"}, {51, "Backspace"}, {53, "Escape"}, {54, "MetaRight"}, {55, "MetaLeft"},
      {56, "ShiftLeft"}, {57, "CapsLock"}, {58, "AltLeft"}, {59, "ControlLeft"}, {60, "ShiftRight"},
      {61, "AltRight"}, {62, "ControlRight"}, {63, "Fn"}, {64, "F17"}, {65, "NumpadDecimal"}, {67, "NumpadMultiply"},
      {69, "NumpadAdd"}, {71, "NumLock"}, {75, "NumpadDivide"}, {76, "NumpadEnter"}, {78, "NumpadSubtract"},
      {79, "F18"}, {80, "F19"}, {81, "NumpadEqual"}, {82, "Numpad0"}, {83, "Numpad1"}, {84, "Numpad2"},
      {85, "Numpad3"}, {86, "Numpad4"}, {87, "Numpad5"}, {88, "Numpad6"}, {89, "Numpad7"}, {90, "F20"},
      {91, "Numpad8"}, {92, "Numpad9"}, {93, "IntlYen"}, {94, "IntlRo"}, {95, "NumpadComma"}, {96, "F5"}, {97, "F6"},
      {98, "F7"}, {99, "F3"}, {100, "F8"}, {101, "F9"}, {102, "Lang2"}, {103, "F11"}, {104, "Lang1"}, {105, "F13"},
      {106, "F16"}, {107, "F14"}, {109, "F10"}, {110, "ContextMenu"}, {111, "F12"}, {113, "F15"}, {114, "Insert"},
      {115, "Home"}, {116, "PageUp"}, {117, "Delete"}, {118, "F4"}, {119, "End"}, {120, "F2"}, {121, "PageDown"},
      {122, "F1"}, {123, "ArrowLeft"}, {124, "ArrowRight"}, {125, "ArrowDown"}, {126, "ArrowUp"},
  };
  return codeIn(codes, keyCode);
}

std::string evdevKeyCode(unsigned keyCode) {
  static const std::unordered_map<unsigned, std::string> codes{
      {1, "Escape"}, {2, "Digit1"}, {3, "Digit2"}, {4, "Digit3"}, {5, "Digit4"}, {6, "Digit5"}, {7, "Digit6"},
      {8, "Digit7"}, {9, "Digit8"}, {10, "Digit9"}, {11, "Digit0"}, {12, "Minus"}, {13, "Equal"}, {14, "Backspace"},
      {15, "Tab"}, {16, "KeyQ"}, {17, "KeyW"}, {18, "KeyE"}, {19, "KeyR"}, {20, "KeyT"}, {21, "KeyY"}, {22, "KeyU"},
      {23, "KeyI"}, {24, "KeyO"}, {25, "KeyP"}, {26, "BracketLeft"}, {27, "BracketRight"}, {28, "Enter"},
      {29, "ControlLeft"}, {30, "KeyA"}, {31, "KeyS"}, {32, "KeyD"}, {33, "KeyF"}, {34, "KeyG"}, {35, "KeyH"},
      {36, "KeyJ"}, {37, "KeyK"}, {38, "KeyL"}, {39, "Semicolon"}, {40, "Quote"}, {41, "Backquote"},
      {42, "ShiftLeft"}, {43, "Backslash"}, {44, "KeyZ"}, {45, "KeyX"}, {46, "KeyC"}, {47, "KeyV"}, {48, "KeyB"},
      {49, "KeyN"}, {50, "KeyM"}, {51, "Comma"}, {52, "Period"}, {53, "Slash"}, {54, "ShiftRight"},
      {55, "NumpadMultiply"}, {56, "AltLeft"}, {57, "Space"}, {58, "CapsLock"}, {59, "F1"}, {60, "F2"}, {61, "F3"},
      {62, "F4"}, {63, "F5"}, {64, "F6"}, {65, "F7"}, {66, "F8"}, {67, "F9"}, {68, "F10"}, {69, "NumLock"},
      {70, "ScrollLock"}, {71, "Numpad7"}, {72, "Numpad8"}, {73, "Numpad9"}, {74, "NumpadSubtract"}, {75, "Numpad4"},
      {76, "Numpad5"}, {77, "Numpad6"}, {78, "NumpadAdd"}, {79, "Numpad1"}, {80, "Numpad2"}, {81, "Numpad3"},
      {82, "Numpad0"}, {83, "NumpadDecimal"}, {86, "IntlBackslash"}, {87, "F11"}, {88, "F12"}, {89, "IntlRo"},
      {96, "NumpadEnter"}, {97, "ControlRight"}, {98, "NumpadDivide"}, {99, "PrintScreen"}, {100, "AltRight"},
      {102, "Home"}, {103, "ArrowUp"}, {104, "PageUp"}, {105, "ArrowLeft"}, {106, "ArrowRight"}, {107, "End"},
      {108, "ArrowDown"}, {109, "PageDown"}, {110, "Insert"}, {111, "Delete"}, {117, "NumpadEqual"}, {119, "Pause"},
      {121, "NumpadComma"}, {124, "IntlYen"}, {125, "MetaLeft"}, {126, "MetaRight"}, {127, "ContextMenu"},
      {183, "F13"}, {184, "F14"}, {185, "F15"}, {186, "F16"}, {187, "F17"}, {188, "F18"}, {189, "F19"}, {190, "F20"},
      {191, "F21"}, {192, "F22"}, {193, "F23"}, {194, "F24"},
  };
  return codeIn(codes, keyCode);
}

std::optional<ContainerId> InputDispatcher::holderOf(SurfaceId surfaceId, Tag tag) const {
  std::optional<ContainerId> holder;
  size_t nearest = 0;
  for (const auto &[id, container] : containers_) {
    if (container.surfaceId != surfaceId) {
      continue;
    }
    auto chain = tree_.chain(tag, container.root);
    if (!chain.empty() && (!holder || chain.size() < nearest)) {
      holder = id;
      nearest = chain.size();
    }
  }
  return holder;
}

bool InputDispatcher::key(SurfaceId surfaceId, Tag tag, bool down, const KeyInput &input) {
  const std::string &id = input.code.empty() ? input.chord.key : input.code;
  auto wasDown = pressedKeys_.find(id);
  bool repeat = input.repeat.value_or(wasDown != pressedKeys_.end());
  bool handled = false;
  if (!down) {
    if (wasDown == pressedKeys_.end()) {
      return false;
    }
    handled = wasDown->second;
    pressedKeys_.erase(wasDown);
  }
  auto holder = holderOf(surfaceId, tag);
  if (!holder) {
    return handled;
  }
  const auto &container = containers_[*holder];
  auto chain = tree_.chain(tag, container.root);
  unsigned held = input.chord.modifiers;
  folly::dynamic payload = folly::dynamic::object("key", input.chord.key)("code", input.code)(
      "shiftKey", (held & Shift) != 0)("altKey", (held & Option) != 0)("ctrlKey", (held & Control) != 0)(
      "metaKey", (held & Command) != 0)("repeat", repeat);
  sendElementEvent(container, chain, down ? &DesktopProps::onKeyDown : &DesktopProps::onKeyUp, down ? "keyDown" : "keyUp",
                   std::move(payload));
  if (!down) {
    return handled;
  }
  KeyChord pressed{.key = normalKey(input.chord.key), .modifiers = held};
  handled = std::any_of(chain.begin(), chain.end(), [&](Tag it) {
    const auto *node = tree_.find(it);
    auto chords = node && node->view.props ? desktopProps(*node->view.props).handledKeys : folly::dynamic(nullptr);
    return chords.isArray() &&
           std::any_of(chords.begin(), chords.end(), [&](const folly::dynamic &chord) { return parseChord(chord) == pressed; });
  });
  pressedKeys_[id] = handled;
  return handled;
}

void InputDispatcher::pointerLeave(SurfaceId surfaceId, const PointerInput &input) {
  updateHover({surfaceId, surfaceId}, {}, input);
  if (gestures_) {
    gestures_->hover(surfaceId, {}, gesturePointer({surfaceId, surfaceId}, input));
  }
  if (pointerSurface_ == surfaceId) {
    pointerSurface_.reset();
    setCursor(Cursor::Auto);
  }
}

bool InputDispatcher::contextMenu(const PointerInput &input) {
  auto container = containers_.find(input.container);
  if (container == containers_.end()) {
    return false;
  }
  auto chain = tree_.hitTest(container->second.root, input.point);
  if (chain.empty()) {
    return false;
  }
  return sendElementEvent(
      container->second,
      chain,
      &DesktopProps::onContextMenu,
      "contextMenu",
      locationPayload(container->second, chain.back(), input.point));
}

std::optional<InputDispatcher::ContextMenuTarget> InputDispatcher::contextMenuAt(const PointerInput &input) const {
  auto container = containers_.find(input.container);
  if (container == containers_.end()) {
    return std::nullopt;
  }
  auto chain = tree_.hitTest(container->second.root, input.point);
  for (auto it = chain.rbegin(); it != chain.rend(); ++it) {
    const auto *node = tree_.find(*it);
    if (node == nullptr || !node->view.props) {
      continue;
    }
    auto menu = parseMenu(desktopProps(*node->view.props).contextMenu);
    if (!menu.empty()) {
      return ContextMenuTarget{.tag = *it, .items = std::move(menu)};
    }
  }
  return std::nullopt;
}

void InputDispatcher::contextMenuSelect(Tag tag, const std::string &id) {
  if (const auto *node = tree_.find(tag)) {
    emitElementEvent(*node, "contextMenuSelect", folly::dynamic::object("id", id));
  }
}

WheelResult InputDispatcher::wheel(const PointerInput &input, const WheelDelta &delta) {
  WheelResult result;
  auto container = containers_.find(input.container);
  if (container == containers_.end()) {
    return result;
  }
  auto chain = tree_.hitTest(container->second.root, input.point);
  if (gestures_) {
    // The fingers' movement: the DOM's deltas are the content's, which natural scrolling moves
    // with the fingers.
    float sign = delta.naturalScrolling ? -1 : 1;
    result.taken = gestures_->scroll(
        container->second.surfaceId,
        chain,
        gesturePointer(container->second, input),
        {static_cast<float>(delta.x) * sign, static_cast<float>(delta.y) * sign},
        delta.phase);
  }
  // A trackpad scroll's beginning and end, which only the gestures needed, move nothing.
  if (delta.x == 0 && delta.y == 0 && delta.z == 0) {
    return result;
  }
  result.heard = sendElementEvent(
      container->second,
      chain,
      &DesktopProps::onWheel,
      "wheel",
      folly::dynamic::object("deltaX", delta.x)("deltaY", delta.y)("deltaZ", delta.z)("deltaMode", delta.mode));
  return result;
}

namespace {

int hexValue(char c) {
  if (c >= '0' && c <= '9') {
    return c - '0';
  }
  if (c >= 'a' && c <= 'f') {
    return c - 'a' + 10;
  }
  if (c >= 'A' && c <= 'F') {
    return c - 'A' + 10;
  }
  return -1;
}

std::string percentDecoded(std::string_view text) {
  std::string out;
  for (size_t i = 0; i < text.size(); ++i) {
    int high = 0;
    int low = 0;
    if (text[i] == '%' && i + 2 < text.size() && (high = hexValue(text[i + 1])) >= 0 &&
        (low = hexValue(text[i + 2])) >= 0) {
      out.push_back(static_cast<char>(high * 16 + low));
      i += 2;
    } else {
      out.push_back(text[i]);
    }
  }
  return out;
}

} // namespace

std::optional<DragOutItem> dragItemOf(const folly::dynamic &prop, const FileAccess *files) {
  if (!prop.isObject()) {
    return std::nullopt;
  }
  // A file only inside the file boundary, as the file uri checked: dropped in Finder, it is copied.
  // The item keeps the pick it reads open for the drag.
  DragOutItem item;
  auto readable = [files, &item](const std::string &uri) -> std::optional<std::string> {
    try {
      auto source = readableSource(files, uri);
      if (source.use != nullptr && source.use->started()) {
        item.uses.push_back(std::move(source.use));
      }
      return std::move(source.uri);
    } catch (const FileRefused &) {
      return std::nullopt;
    }
  };
  if (auto list = prop.get_ptr("files"); list != nullptr && list->isArray()) {
    for (const auto &file : *list) {
      if (file.isString() && isFileScheme(file.asString())) {
        if (auto uri = readable(file.asString())) {
          item.files.push_back(*uri);
        }
      }
    }
  }
  if (auto text = prop.get_ptr("text"); text != nullptr && text->isString()) {
    item.text = text->asString();
  }
  if (auto url = prop.get_ptr("url"); url != nullptr && url->isString() && !url->asString().empty()) {
    item.url = isFileScheme(url->asString()) ? readable(url->asString()) : url->asString();
  }
  if (item.files.empty() && !item.text && !item.url) {
    return std::nullopt;
  }
  return item;
}

DragItems dragItems(const std::vector<std::string> &urls, std::optional<std::string> text) {
  DragItems items;
  items.text = std::move(text);
  for (const auto &url : urls) {
    if (url.rfind("file:", 0) != 0) {
      items.urls.push_back(url);
      continue;
    }
    std::string_view path(url);
    while (path.size() > 1 && path.back() == '/') {
      path.remove_suffix(1);
    }
    auto slash = path.rfind('/');
    auto last = slash == std::string_view::npos ? path : path.substr(slash + 1);
    items.files.push_back({.uri = url, .name = percentDecoded(last)});
  }
  // The toolkit offers a dragged url as text too, and a file as its path: several of them a line
  // each (a file manager's drag of more than one file).
  if (items.text) {
    // Each url, and each file url's decoded path, once: a drag of thousands of files stays linear.
    std::unordered_set<std::string> offered;
    for (const auto &url : urls) {
      offered.insert(url);
      if (url.rfind("file://", 0) == 0) {
        offered.insert(percentDecoded(std::string_view(url).substr(7)));
      }
    }
    auto repeats = [&offered](std::string_view line) { return offered.count(std::string(line)) > 0; };
    bool onlyUrls = !urls.empty();
    std::string_view rest = *items.text;
    while (onlyUrls && !rest.empty()) {
      auto end = rest.find('\n');
      auto line = rest.substr(0, end);
      if (!line.empty() && line.back() == '\r') {
        line.remove_suffix(1);
      }
      onlyUrls = line.empty() || repeats(line);
      rest = end == std::string_view::npos ? std::string_view() : rest.substr(end + 1);
    }
    if (onlyUrls) {
      items.text.reset();
    }
  }
  return items;
}

folly::dynamic dropPayload(const DragItems &items) {
  auto files = folly::dynamic::array();
  for (const auto &file : items.files) {
    files.push_back(folly::dynamic::object("uri", file.uri)("name", file.name));
  }
  auto urls = folly::dynamic::array();
  for (const auto &url : items.urls) {
    urls.push_back(url);
  }
  return folly::dynamic::object("files", std::move(files))(
      "text", items.text ? folly::dynamic(*items.text) : folly::dynamic(nullptr))("urls", std::move(urls));
}

std::optional<Tag> InputDispatcher::dropTargetAt(const PointerInput &input) const {
  auto container = containers_.find(input.container);
  if (container == containers_.end()) {
    return std::nullopt;
  }
  auto chain = tree_.hitTest(container->second.root, input.point);
  for (auto it = chain.rbegin(); it != chain.rend(); ++it) {
    const auto *node = tree_.find(*it);
    if (node != nullptr && node->view.props && desktopProps(*node->view.props).fileDrop) {
      return *it;
    }
  }
  return std::nullopt;
}

void InputDispatcher::leaveDropTarget() {
  if (!dropTarget_) {
    return;
  }
  auto tag = dropTarget_->tag;
  dropTarget_.reset();
  if (const auto *node = tree_.find(tag)) {
    emitElementEvent(*node, "dropLeave", folly::dynamic::object());
  }
}

bool InputDispatcher::dragOver(const PointerInput &input, const DragItems &items) {
  auto target = dropTargetAt(input);
  if (dropTarget_ && target == dropTarget_->tag && dropTarget_->container == input.container) {
    return true;
  }
  leaveDropTarget();
  if (!target) {
    return false;
  }
  if (items.pending) {
    return true;
  }
  dropTarget_ = DropTarget{input.container, *target};
  if (const auto *node = tree_.find(*target)) {
    emitElementEvent(*node, "dropEnter", dropPayload(items));
  }
  return true;
}

void InputDispatcher::dragExit(ContainerId container) {
  if (dropTarget_ && dropTarget_->container == container) {
    leaveDropTarget();
  }
}

bool InputDispatcher::drop(const PointerInput &input, const DragItems &items) {
  auto target = dropTargetAt(input);
  if (dropTarget_ && dropTarget_->tag != target) {
    leaveDropTarget();
  }
  dropTarget_.reset();
  const auto *node = target ? tree_.find(*target) : nullptr;
  if (node == nullptr) {
    return false;
  }
  emitElementEvent(*node, "dropPerform", dropPayload(items));
  return true;
}

void InputDispatcher::didMount(SurfaceId surfaceId) {
  if (pointerSurface_ == surfaceId) {
    setCursor(cursorFor(tree_, hovered(surfaceId)));
  }
}

bool InputDispatcher::sendElementEvent(
    const Container &container,
    const std::vector<Tag> &chain,
    bool DesktopProps::*optIn,
    const std::string &name,
    folly::dynamic payload) {
  bool asked = false;
  for (auto tag : chain) {
    const auto *node = tree_.find(tag);
    if (node && node->view.props && desktopProps(*node->view.props).*optIn) {
      asked = true;
      break;
    }
  }
  const auto *target = chain.empty() ? nullptr : tree_.find(chain.back());
  if (!asked || target == nullptr) {
    return false;
  }
  emitElementEvent(*target, name, std::move(payload));
  return true;
}

void InputDispatcher::setGestures(Gestures *gestures) {
  gestures_ = gestures;
  if (gestures_) {
    gestures_->onClaim = [this] { claimPress(); };
  }
}

GesturePointer InputDispatcher::gesturePointer(const Container &container, const PointerInput &input) const {
  auto origin = pageOrigin(container);
  return {
      .id = 1,
      .page = {input.point.x + origin.x, input.point.y + origin.y},
      .time = input.timestamp * 1000,
      .button = gestureButton_,
  };
}

void InputDispatcher::cancelGesturePress() {
  if (!gesturePress_) {
    return;
  }
  gesturePress_.reset();
  gestureButton_ = 0;
  if (gestures_) {
    gestures_->pointerCancel();
  }
}

void InputDispatcher::claimPress() {
  if (!press_ || !lastInput_) {
    return;
  }
  sendTouch(TouchPhase::Cancel, *lastInput_);
  press_.reset();
}

void InputDispatcher::magnify(const PointerInput &input, double magnification, GesturePhase phase) {
  auto container = containers_.find(input.container);
  if (gestures_ && container != containers_.end()) {
    gestures_->magnify(
        container->second.surfaceId,
        tree_.hitTest(container->second.root, input.point),
        gesturePointer(container->second, input),
        magnification,
        phase);
  }
}

void InputDispatcher::rotate(const PointerInput &input, double degrees, GesturePhase phase) {
  auto container = containers_.find(input.container);
  if (gestures_ && container != containers_.end()) {
    gestures_->rotate(
        container->second.surfaceId,
        tree_.hitTest(container->second.root, input.point),
        gesturePointer(container->second, input),
        degrees,
        phase);
  }
}

folly::dynamic InputDispatcher::locationPayload(const Container &container, Tag target, Point point) const {
  auto page = pageOrigin(container);
  auto local = localPoint(target, container.root, point);
  return folly::dynamic::object("pageX", point.x + page.x)("pageY", point.y + page.y)("locationX", local.x)(
      "locationY", local.y);
}

void InputDispatcher::setCursor(Cursor cursor) {
  if (cursor_ == cursor) {
    return;
  }
  cursor_ = cursor;
  if (onCursor) {
    onCursor(cursor);
  }
}

void InputDispatcher::updateHover(const Container &container, std::vector<Tag> chain, const PointerInput &input) {
  auto &before = hovered_[container.surfaceId];
  auto event = pointerEvent(input, pageOrigin(container));
  // React Native's PointerEventsProcessor tracks hover itself from the moves it is sent, as React
  // Native iOS sends them: it sends over, out, enter and leave to the views that listen, and the
  // move itself only when a view in the path does. A platform leave means the pointer left the
  // surface. Sending enter or leave here as well would deliver each twice.
  if (!chain.empty()) {
    if (const auto *node = tree_.find(chain.back())) {
      event.offsetPoint = localPoint(chain.back(), container.root, input.point);
      emitPointer(PointerKind::Move, *node, event);
    }
    pointerSurface_ = container.surfaceId;
  } else if (!before.empty()) {
    // The processor needs a view of the surface to name; the one the pointer was last over.
    for (size_t i = before.size(); i-- > 0;) {
      if (const auto *node = tree_.find(before[i])) {
        emitPointer(PointerKind::Leave, *node, event);
        break;
      }
    }
  }
  setCursor(cursorFor(tree_, chain));
  before = std::move(chain);
}

void InputDispatcher::sendTouch(TouchPhase phase, const PointerInput &input) {
  auto container = containers_.find(press_->container);
  const auto *target = tree_.find(press_->target);
  if (container == containers_.end() || target == nullptr) {
    return;
  }
  auto root = container->second.root;
  // Touches are reported in the surface's coordinates (page) and the target's (offset), whichever
  // container the press is in. The pointer may be over another container now (a popover).
  auto rootOrigin = pageOrigin(container->second);
  auto over = containers_.find(input.container);
  auto inputOrigin = over != containers_.end() ? pageOrigin(over->second) : rootOrigin;
  Point page{input.point.x + inputOrigin.x, input.point.y + inputOrigin.y};
  Touch touch;
  touch.pagePoint = page;
  touch.offsetPoint = localPoint(press_->target, root, {page.x - rootOrigin.x, page.y - rootOrigin.y});
  touch.screenPoint = input.screenPoint;
  touch.identifier = 0;
  touch.target = press_->target;
  touch.force = input.pressure;
  touch.timestamp = input.timestamp;
  touch.timeStamp = HighResTimeStamp::now();
  TouchEvent event;
  event.changedTouches.insert(touch);
  if (phase != TouchPhase::End && phase != TouchPhase::Cancel) {
    event.touches.insert(touch);
    event.targetTouches.insert(touch);
  }
  emitTouch(phase, *target, event);
}

Point InputDispatcher::localPoint(Tag tag, Tag root, Point point) const {
  if (auto local = tree_.pointIn(tag, root, point)) {
    return *local;
  }
  auto origin = tree_.originIn(tag, root).value_or(Point{0, 0});
  return {point.x - origin.x, point.y - origin.y};
}

Point InputDispatcher::pageOrigin(const Container &container) const {
  return tree_.originIn(container.root, container.surfaceId).value_or(Point{0, 0});
}

PointerEvent InputDispatcher::pointerEvent(const PointerInput &input, Point pageOrigin) const {
  PointerEvent event{};
  event.pointerId = 1;
  event.pressure = input.pressure;
  event.pointerType = "mouse";
  event.clientPoint = {input.point.x + pageOrigin.x, input.point.y + pageOrigin.y};
  event.screenPoint = input.screenPoint;
  event.offsetPoint = input.point;
  event.width = 1;
  event.height = 1;
  event.detail = 0;
  event.buttons = input.buttons;
  event.isPrimary = true;
  event.button = -1;
  event.timeStamp = HighResTimeStamp::now();
  return event;
}

void InputDispatcher::emitTouch(TouchPhase phase, const ViewTree::Node &target, const TouchEvent &event) {
  auto emitter = touchEmitter(target);
  if (!emitter) {
    return;
  }
  switch (phase) {
    case TouchPhase::Start:
      emitter->onTouchStart(event);
      break;
    case TouchPhase::Move:
      emitter->onTouchMove(event);
      break;
    case TouchPhase::End:
      emitter->onTouchEnd(event);
      break;
    case TouchPhase::Cancel:
      emitter->onTouchCancel(event);
      break;
  }
}

void InputDispatcher::emitPointer(PointerKind kind, const ViewTree::Node &node, const PointerEvent &event) {
  auto emitter = touchEmitter(node);
  if (!emitter) {
    return;
  }
  switch (kind) {
    case PointerKind::Enter:
      emitter->onPointerEnter(event);
      break;
    case PointerKind::Leave:
      emitter->onPointerLeave(event);
      break;
    case PointerKind::Move:
      emitter->onPointerMove(event);
      break;
    case PointerKind::Over:
      emitter->onPointerOver(event);
      break;
    case PointerKind::Out:
      emitter->onPointerOut(event);
      break;
  }
}

void InputDispatcher::emitElementEvent(const ViewTree::Node &node, const std::string &name, folly::dynamic payload) {
  if (node.view.eventEmitter) {
    auto category = name == "wheel" ? RawEvent::Category::Continuous : RawEvent::Category::Discrete;
    node.view.eventEmitter->dispatchEvent(name, std::move(payload), category);
  }
}

} // namespace ngn
