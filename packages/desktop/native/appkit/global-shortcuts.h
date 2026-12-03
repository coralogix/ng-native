// The app's system-wide shortcuts over Carbon's hot keys, as the core's GlobalShortcutBackend
// (global-shortcuts.h). RegisterEventHotKey needs no Accessibility permission, takes only the exact
// chord, and is refused one another app already holds.
#pragma once

#include "ngn/global-shortcuts.h"

#include <cstdint>
#include <functional>
#include <map>
#include <optional>
#include <string>

namespace ngn::appkit {

// The virtual key code (kVK_*) of a key as KeyboardEvent.key names it, for the key's place on a US
// keyboard; nothing for a key with none.
std::optional<uint32_t> hotKeyCode(const std::string &key);
// Carbon's modifier flags for the chord.
uint32_t hotKeyModifiers(const GlobalChord &chord);

class AppKitGlobalShortcuts final : public GlobalShortcutBackend {
 public:
  // `pressed` gets the id of each chord pressed, on the main thread.
  explicit AppKitGlobalShortcuts(std::function<void(int id)> pressed);
  ~AppKitGlobalShortcuts() override;
  // From any thread: Carbon's hot keys belong to the main thread's event loop, so each call runs
  // there. Registered from another thread, a hot key reports success and never fires.
  bool add(int id, const GlobalChord &chord) override;
  void remove(int id) override;
  // A hot key's press, as Carbon reports it to the handler.
  void pressed(int id) const;

 private:
  std::function<void(int)> pressed_;
  void *handler_{nullptr};
  std::map<int, void *> refs_;
};

} // namespace ngn::appkit
