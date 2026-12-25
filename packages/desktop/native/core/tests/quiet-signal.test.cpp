#include "ngn/quiet-signal.h"

#include <doctest/doctest.h>

#include <spawn.h>
#include <sys/wait.h>

extern char **environ;

TEST_CASE("catchQuietly leaves a program the host starts with the signal's default action") {
  struct sigaction before {};
  sigaction(SIGTERM, nullptr, &before);
  ngn::catchQuietly(SIGTERM);
  // A shell that sends itself SIGTERM ends by it, as it would not if the host ignored the signal.
  const char *argv[] = {"/bin/sh", "-c", "kill -TERM $$; exit 0", nullptr};
  pid_t pid = 0;
  int spawned = posix_spawn(&pid, "/bin/sh", nullptr, nullptr, const_cast<char **>(argv), environ);
  int status = 0;
  if (spawned == 0) {
    waitpid(pid, &status, 0);
  }
  sigaction(SIGTERM, &before, nullptr);
  REQUIRE(spawned == 0);
  CHECK(WIFSIGNALED(status));
  CHECK(WTERMSIG(status) == SIGTERM);
}
