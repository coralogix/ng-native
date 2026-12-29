#import "global-shortcuts.h"

#import <AppKit/AppKit.h>
#import <Carbon/Carbon.h>

#include <unordered_map>

namespace ngn::appkit {

namespace {

constexpr OSType kSignature = 'NGNG';

void onMain(dispatch_block_t block) {
  if (NSThread.isMainThread) {
    block();
  } else {
    dispatch_sync(dispatch_get_main_queue(), block);
  }
}

// Without waiting: on quit the main thread waits for the JavaScript thread, which gives its
// shortcuts back as the app's services are destroyed, so waiting here would hang. The main queue
// runs in order, so an `add` made after still runs after it.
void laterOnMain(dispatch_block_t block) {
  if (NSThread.isMainThread) {
    block();
  } else {
    dispatch_async(dispatch_get_main_queue(), block);
  }
}

OSStatus onHotKey(EventHandlerCallRef, EventRef event, void *context) {
  EventHotKeyID hotKey{};
  GetEventParameter(event, kEventParamDirectObject, typeEventHotKeyID, nullptr, sizeof(hotKey), nullptr, &hotKey);
  if (hotKey.signature != kSignature) {
    return eventNotHandledErr;
  }
  auto *state = static_cast<const AppKitGlobalShortcuts::State *>(context);
  if (state->pressed) {
    state->pressed(static_cast<int>(hotKey.id));
  }
  return noErr;
}

} // namespace

std::optional<uint32_t> hotKeyCode(const std::string &key) {
  static const std::unordered_map<std::string, uint32_t> codes = {
      {"a", kVK_ANSI_A}, {"b", kVK_ANSI_B}, {"c", kVK_ANSI_C}, {"d", kVK_ANSI_D}, {"e", kVK_ANSI_E},
      {"f", kVK_ANSI_F}, {"g", kVK_ANSI_G}, {"h", kVK_ANSI_H}, {"i", kVK_ANSI_I}, {"j", kVK_ANSI_J},
      {"k", kVK_ANSI_K}, {"l", kVK_ANSI_L}, {"m", kVK_ANSI_M}, {"n", kVK_ANSI_N}, {"o", kVK_ANSI_O},
      {"p", kVK_ANSI_P}, {"q", kVK_ANSI_Q}, {"r", kVK_ANSI_R}, {"s", kVK_ANSI_S}, {"t", kVK_ANSI_T},
      {"u", kVK_ANSI_U}, {"v", kVK_ANSI_V}, {"w", kVK_ANSI_W}, {"x", kVK_ANSI_X}, {"y", kVK_ANSI_Y},
      {"z", kVK_ANSI_Z}, {"0", kVK_ANSI_0}, {"1", kVK_ANSI_1}, {"2", kVK_ANSI_2}, {"3", kVK_ANSI_3},
      {"4", kVK_ANSI_4}, {"5", kVK_ANSI_5}, {"6", kVK_ANSI_6}, {"7", kVK_ANSI_7}, {"8", kVK_ANSI_8},
      {"9", kVK_ANSI_9}, {"-", kVK_ANSI_Minus}, {"=", kVK_ANSI_Equal}, {"[", kVK_ANSI_LeftBracket},
      {"]", kVK_ANSI_RightBracket}, {"\\", kVK_ANSI_Backslash}, {";", kVK_ANSI_Semicolon},
      {"'", kVK_ANSI_Quote}, {",", kVK_ANSI_Comma}, {".", kVK_ANSI_Period}, {"/", kVK_ANSI_Slash},
      {"`", kVK_ANSI_Grave}, {" ", kVK_Space}, {"Enter", kVK_Return}, {"Tab", kVK_Tab},
      {"Escape", kVK_Escape}, {"Backspace", kVK_Delete}, {"Delete", kVK_ForwardDelete},
      {"Home", kVK_Home}, {"End", kVK_End}, {"PageUp", kVK_PageUp}, {"PageDown", kVK_PageDown},
      {"ArrowLeft", kVK_LeftArrow}, {"ArrowRight", kVK_RightArrow}, {"ArrowUp", kVK_UpArrow},
      {"ArrowDown", kVK_DownArrow}, {"F1", kVK_F1}, {"F2", kVK_F2}, {"F3", kVK_F3}, {"F4", kVK_F4},
      {"F5", kVK_F5}, {"F6", kVK_F6}, {"F7", kVK_F7}, {"F8", kVK_F8}, {"F9", kVK_F9}, {"F10", kVK_F10},
      {"F11", kVK_F11}, {"F12", kVK_F12}, {"F13", kVK_F13}, {"F14", kVK_F14}, {"F15", kVK_F15},
      {"F16", kVK_F16}, {"F17", kVK_F17}, {"F18", kVK_F18}, {"F19", kVK_F19}, {"F20", kVK_F20},
  };
  auto it = codes.find(key);
  return it != codes.end() ? std::optional<uint32_t>(it->second) : std::nullopt;
}

uint32_t hotKeyModifiers(const GlobalChord &chord) {
  return (chord.meta ? cmdKey : 0) | (chord.ctrl ? controlKey : 0) | (chord.alt ? optionKey : 0) |
      (chord.shift ? shiftKey : 0);
}

AppKitGlobalShortcuts::AppKitGlobalShortcuts(std::function<void(int)> pressed)
    : state_(std::make_shared<State>(State{std::move(pressed)})) {
  auto state = state_;
  onMain(^{
    EventTypeSpec spec{kEventClassKeyboard, kEventHotKeyPressed};
    EventHandlerRef handler = nullptr;
    InstallApplicationEventHandler(&onHotKey, 1, &spec, state.get(), &handler);
    state->handler = handler;
  });
}

AppKitGlobalShortcuts::~AppKitGlobalShortcuts() {
  // The block keeps the state, which the handler reads, until the handler is gone.
  auto state = state_;
  laterOnMain(^{
    for (const auto &[id, ref] : state->refs) {
      UnregisterEventHotKey(static_cast<EventHotKeyRef>(ref));
    }
    if (state->handler != nullptr) {
      RemoveEventHandler(static_cast<EventHandlerRef>(state->handler));
    }
  });
}

bool AppKitGlobalShortcuts::add(int id, const GlobalChord &chord) {
  auto code = hotKeyCode(chord.key);
  if (!code) {
    return false;
  }
  uint32_t modifiers = hotKeyModifiers(chord);
  auto state = state_;
  __block EventHotKeyRef ref = nullptr;
  __block OSStatus status = noErr;
  onMain(^{
    status = RegisterEventHotKey(*code, modifiers, EventHotKeyID{kSignature, static_cast<UInt32>(id)},
                                 GetApplicationEventTarget(), 0, &ref);
    if (status == noErr && ref != nullptr) {
      state->refs[id] = ref;
    }
  });
  return status == noErr && ref != nullptr;
}

void AppKitGlobalShortcuts::remove(int id) {
  auto state = state_;
  laterOnMain(^{
    if (auto it = state->refs.find(id); it != state->refs.end()) {
      UnregisterEventHotKey(static_cast<EventHotKeyRef>(it->second));
      state->refs.erase(it);
    }
  });
}

} // namespace ngn::appkit
