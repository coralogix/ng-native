// A signal the host reads some other way (a dispatch source, a signalfd), taken from its default
// action without ignoring it.
#pragma once

#include <signal.h>

namespace ngn {

// Catches `signal` with a handler that does nothing. Not SIG_IGN: an ignored signal stays ignored
// across exec, so every program the app starts (a shell, a dev server) would ignore it too, while
// a caught one is reset to its default there.
inline void catchQuietly(int signal) {
  ::signal(signal, [](int) {});
}

} // namespace ngn
