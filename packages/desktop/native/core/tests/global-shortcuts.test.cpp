#include "helpers.h"
#include "ngn/global-shortcuts.h"

#include <doctest/doctest.h>
#include <folly/json.h>

using folly::dynamic;
using ngn::GlobalChord;
using ngn::GlobalShortcutHost;

namespace {

struct FakeShortcuts final : ngn::GlobalShortcutBackend {
  std::vector<std::string> log;
  // A chord another app holds.
  std::string held = "F1";
  bool add(int id, const GlobalChord &chord) override {
    if (chord.key == held) {
      return false;
    }
    log.push_back("add " + std::to_string(id) + " " + (chord.meta ? "meta+" : "") + (chord.ctrl ? "ctrl+" : "") +
                  (chord.alt ? "alt+" : "") + (chord.shift ? "shift+" : "") + chord.key);
    return true;
  }
  void remove(int id) override {
    log.push_back("remove " + std::to_string(id));
  }
};

std::shared_ptr<ngn::NativeModule> recording(std::shared_ptr<ngn::NativeModule> module, std::vector<std::string> &out) {
  module->setEmitter([&out](const std::string &event, dynamic body) {
    folly::json::serialization_opts opts;
    opts.sort_keys = true;
    out.push_back(event + " " + folly::json::serialize(body, opts));
  });
  return module;
}

dynamic chord(const char *key, bool meta = false, bool alt = false) {
  return dynamic::object("key", key)("meta", meta)("ctrl", false)("alt", alt)("shift", false);
}

} // namespace

TEST_CASE("NgNativeGlobalShortcuts takes a chord, sends its presses, and gives it back") {
  auto backend = std::make_shared<FakeShortcuts>();
  auto host = std::make_shared<GlobalShortcutHost>(backend);
  std::vector<std::string> events;
  auto module = recording(ngn::makeGlobalShortcutsModule(host), events);
  CHECK(module->call("register", dynamic::array(1, chord("ArrowRight", true, true))) == true);
  host->press(1);
  CHECK(events == std::vector<std::string>{"ngNativeGlobalShortcuts {\"id\":1,\"type\":\"press\"}"});

  module->call("unregister", dynamic::array(1));
  // A press after it was given back, or for an id never taken, is not sent.
  host->press(1);
  host->press(7);
  CHECK(events.size() == 1);
  CHECK(backend->log == std::vector<std::string>{"add 1 meta+alt+ArrowRight", "remove 1"});
}

TEST_CASE("a chord the OS refuses, or one with no key, is not taken") {
  auto backend = std::make_shared<FakeShortcuts>();
  auto host = std::make_shared<GlobalShortcutHost>(backend);
  auto module = ngn::makeGlobalShortcutsModule(host);
  CHECK(module->call("register", dynamic::array(1, chord("F1"))) == false);
  CHECK(module->call("register", dynamic::array(2, dynamic::object("meta", true))) == false);
  CHECK(module->call("register", dynamic::array(3, nullptr)) == false);
  // Nothing was taken, so nothing is given back.
  module->call("unregister", dynamic::array(1));
  CHECK(backend->log.empty());
}

TEST_CASE("registering an id again replaces its chord") {
  auto backend = std::make_shared<FakeShortcuts>();
  auto host = std::make_shared<GlobalShortcutHost>(backend);
  auto module = ngn::makeGlobalShortcutsModule(host);
  module->call("register", dynamic::array(1, chord("b", true)));
  module->call("register", dynamic::array(1, chord("n", true)));
  CHECK(backend->log == std::vector<std::string>{"add 1 meta+b", "remove 1", "add 1 meta+n"});
}

TEST_CASE("a reloaded app's global shortcuts are given back, so none outlives the app that took it") {
  auto backend = std::make_shared<FakeShortcuts>();
  auto host = std::make_shared<GlobalShortcutHost>(backend);
  auto first = ngn::makeGlobalShortcutsModule(host);
  first->call("register", dynamic::array(1, chord("b", true)));
  first->call("register", dynamic::array(2, chord("n", true)));
  first.reset();
  std::vector<std::string> events;
  auto second = recording(ngn::makeGlobalShortcutsModule(host), events);
  CHECK(backend->log == std::vector<std::string>{"add 1 meta+b", "add 2 meta+n", "remove 1", "remove 2"});
  host->press(1);
  CHECK(events.empty());
}
