// The app's system-wide shortcuts over Carbon's hot keys, as the core's GlobalShortcutBackend
// (global-shortcuts.h). RegisterEventHotKey needs no Accessibility permission and takes only the
// exact chord. It refuses a chord this app already holds, but not one another app holds: both get it.
#pragma once

#include "ngn/global-shortcuts.h"

#include <cstdint>
#include <functional>
#include <map>
#include <memory>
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
  // there. Registered from another thread, a hot key reports success and never fires. `add` waits
  // for its answer; `remove` and the destructor do not, so quitting never waits on the main thread.
  bool add(int id, const GlobalChord &chord) override;
  void remove(int id) override;

  // Read and written on the main thread only, and kept by the blocks queued there, so a removal
  // that runs after the backend is gone still finds it.
  struct State {
    std::function<void(int)> pressed;
    void *handler{nullptr};
    std::map<int, void *> refs;
  };

 private:
  std::shared_ptr<State> state_;
};

} // namespace ngn::appkit
