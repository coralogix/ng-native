// The app's system-wide shortcuts (`NgNativeGlobalShortcuts`): a chord that reaches the app while
// another app is in front, as a launcher's summon key does. Each is the app's own until it
// takes it back or reloads. A chord this app already holds is refused; one another app holds is
// not, and both get it, since macOS cannot tell.
//
// JavaScript registers `register(id, chord)`, where the chord is `{ key, meta, ctrl, alt, shift }`
// as @ng-native/device's parseShortcut reads it, and answers whether it was taken. A press arrives
// on `ngNativeGlobalShortcuts` as `{ type: 'press', id }`.
#pragma once

#include "ngn/native-module.h"
#include "ngn/tray-and-dock.h"

#include <memory>
#include <mutex>
#include <optional>
#include <set>
#include <string>

namespace ngn {

struct GlobalChord {
  // As KeyboardEvent.key names it, a letter in lower case: `k`, `,`, `ArrowRight`, `F5`.
  std::string key;
  bool meta{false};
  bool ctrl{false};
  bool alt{false};
  bool shift{false};
  bool operator==(const GlobalChord &) const = default;
};

// The chord JavaScript sent, or nothing for one with no key.
std::optional<GlobalChord> parseGlobalChord(const folly::dynamic &chord);

class GlobalShortcutBackend {
 public:
  virtual ~GlobalShortcutBackend() = default;
  // Takes the chord under `id`; false when the OS refuses it (this app already holds it, or the key
  // is one the backend cannot name).
  virtual bool add(int id, const GlobalChord &chord) = 0;
  virtual void remove(int id) = 0;
};

class GlobalShortcutHost {
 public:
  explicit GlobalShortcutHost(std::shared_ptr<GlobalShortcutBackend> backend);
  // An id already taken is given up first, so registering it again replaces its chord.
  bool add(int id, const folly::dynamic &chord);
  void remove(int id);
  // The backend's report of a press, sent on to JavaScript.
  void press(int id);
  // A reloaded app starts with none: the old one's are given up as the new one's module starts.
  std::shared_ptr<void> attach(EventSource::Listener listener);

 private:
  void removeAll();
  std::shared_ptr<GlobalShortcutBackend> backend_;
  EventSource events_;
  std::mutex mutex_;
  std::set<int> ids_;
};

std::shared_ptr<NativeModule> makeGlobalShortcutsModule(std::shared_ptr<GlobalShortcutHost> host);

} // namespace ngn
