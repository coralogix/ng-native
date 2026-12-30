// The AppKit global shortcuts' key codes and modifiers, and a real Carbon hot key taken and given back.
#include "../global-shortcuts.h"

#include <doctest/doctest.h>

#import <AppKit/AppKit.h>
#import <Carbon/Carbon.h>

using ngn::GlobalChord;
using ngn::appkit::hotKeyCode;
using ngn::appkit::hotKeyModifiers;

TEST_CASE("a global shortcut's key is the virtual key code of its place on a US keyboard") {
  CHECK(hotKeyCode("k") == std::optional<uint32_t>(kVK_ANSI_K));
  CHECK(hotKeyCode("ArrowRight") == std::optional<uint32_t>(kVK_RightArrow));
  CHECK(hotKeyCode(",") == std::optional<uint32_t>(kVK_ANSI_Comma));
  CHECK(hotKeyCode(" ") == std::optional<uint32_t>(kVK_Space));
  CHECK(hotKeyCode("F12") == std::optional<uint32_t>(kVK_F12));
  CHECK_FALSE(hotKeyCode("K"));
  CHECK_FALSE(hotKeyCode("Hyper"));
}

TEST_CASE("a global shortcut's modifiers are Carbon's flags") {
  CHECK(hotKeyModifiers(GlobalChord{.key = "b", .meta = true, .alt = true}) == (cmdKey | optionKey));
  CHECK(hotKeyModifiers(GlobalChord{.key = "b", .ctrl = true, .shift = true}) == (controlKey | shiftKey));
  CHECK(hotKeyModifiers(GlobalChord{.key = "b"}) == 0);
}

TEST_CASE("AppKitGlobalShortcuts takes a chord from another thread, refuses a key it cannot name, and gives it back") {
  [NSApplication sharedApplication];
  ngn::appkit::AppKitGlobalShortcuts shortcuts([](int) {});
  // An unlikely chord, so no other app on the machine holds it.
  GlobalChord chord{.key = "F19", .ctrl = true, .alt = true, .shift = true};
  auto *backend = &shortcuts;
  __block bool taken = false;
  dispatch_semaphore_t done = dispatch_semaphore_create(0);
  // Methods are called on the JavaScript thread; each still reaches Carbon on the main one.
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    taken = backend->add(1, chord);
    dispatch_semaphore_signal(done);
  });
  while (dispatch_semaphore_wait(done, DISPATCH_TIME_NOW) != 0) {
    [NSRunLoop.mainRunLoop runMode:NSDefaultRunLoopMode beforeDate:[NSDate dateWithTimeIntervalSinceNow:0.01]];
  }
  CHECK(taken);
  // Carbon refuses the same chord twice, so a second registration shows the first still held.
  CHECK_FALSE(shortcuts.add(2, chord));
  shortcuts.remove(1);
  CHECK(shortcuts.add(3, chord));
  shortcuts.remove(3);
  CHECK_FALSE(shortcuts.add(4, GlobalChord{.key = "Hyper"}));
}

TEST_CASE("AppKitGlobalShortcuts gives a chord back from another thread while the main thread waits for it") {
  [NSApplication sharedApplication];
  GlobalChord chord{.key = "F18", .ctrl = true, .alt = true, .shift = true};
  dispatch_semaphore_t done = dispatch_semaphore_create(0);
  {
    ngn::appkit::AppKitGlobalShortcuts shortcuts([](int) {});
    REQUIRE(shortcuts.add(1, chord));
    auto *backend = &shortcuts;
    // As on quit: the main thread waits for the JavaScript thread, whose service gives the chord back.
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      backend->remove(1);
      dispatch_semaphore_signal(done);
    });
    CHECK(dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC)) == 0);
  }
  // The removal, and the destructor's, run once the main thread is free; the chord is free again.
  [NSRunLoop.mainRunLoop runMode:NSDefaultRunLoopMode beforeDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
  ngn::appkit::AppKitGlobalShortcuts again([](int) {});
  CHECK(again.add(1, chord));
  again.remove(1);
}
