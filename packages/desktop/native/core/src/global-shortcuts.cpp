#include "ngn/global-shortcuts.h"


namespace ngn {

std::optional<GlobalChord> parseGlobalChord(const folly::dynamic &chord) {
  if (!chord.isObject()) {
    return std::nullopt;
  }
  const auto *key = chord.get_ptr("key");
  if (key == nullptr || !key->isString() || key->asString().empty()) {
    return std::nullopt;
  }
  auto held = [&](const char *name) {
    const auto *value = chord.get_ptr(name);
    return value != nullptr && value->isBool() && value->asBool();
  };
  return GlobalChord{.key = key->asString(), .meta = held("meta"), .ctrl = held("ctrl"), .alt = held("alt"), .shift = held("shift")};
}

GlobalShortcutHost::GlobalShortcutHost(std::shared_ptr<GlobalShortcutBackend> backend) : backend_(std::move(backend)) {}

bool GlobalShortcutHost::add(int id, const folly::dynamic &chord) {
  remove(id);
  auto parsed = parseGlobalChord(chord);
  if (!parsed || !backend_->add(id, *parsed)) {
    return false;
  }
  std::lock_guard lock(mutex_);
  ids_.insert(id);
  return true;
}

void GlobalShortcutHost::remove(int id) {
  {
    std::lock_guard lock(mutex_);
    if (ids_.erase(id) == 0) {
      return;
    }
  }
  backend_->remove(id);
}

void GlobalShortcutHost::removeAll() {
  std::set<int> ids;
  {
    std::lock_guard lock(mutex_);
    ids.swap(ids_);
  }
  for (int id : ids) {
    backend_->remove(id);
  }
}

void GlobalShortcutHost::press(int id) {
  {
    std::lock_guard lock(mutex_);
    if (!ids_.contains(id)) {
      return;
    }
  }
  events_.send(folly::dynamic::object("type", "press")("id", id));
}

std::shared_ptr<void> GlobalShortcutHost::attach(EventSource::Listener listener) {
  bool reloaded = false;
  auto subscription = events_.listen(std::move(listener), reloaded);
  if (reloaded) {
    removeAll();
  }
  return subscription;
}

std::shared_ptr<NativeModule> makeGlobalShortcutsModule(std::shared_ptr<GlobalShortcutHost> host) {
  // Sends the host's presses while it lives.
  struct GlobalShortcuts : NativeModule {
    std::shared_ptr<void> subscription;
    explicit GlobalShortcuts(const std::shared_ptr<GlobalShortcutHost> &host) : NativeModule("NgNativeGlobalShortcuts") {
      sync("register", [host](const folly::dynamic &args) {
        return folly::dynamic(args.size() > 1 && args[0].isNumber() && host->add(static_cast<int>(args[0].asInt()), args[1]));
      });
      async("unregister", [host](const folly::dynamic &args, std::vector<JsCallback>) {
        if (args.size() > 0 && args[0].isNumber()) {
          host->remove(static_cast<int>(args[0].asInt()));
        }
      });
      listeners();
      subscription = host->attach([this](const folly::dynamic &event) { emit("ngNativeGlobalShortcuts", event); });
    }
  };
  return std::make_shared<GlobalShortcuts>(host);
}

} // namespace ngn
