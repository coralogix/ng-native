#!/usr/bin/env bash
# Runs `docker build` with its arguments, giving each attempt a time limit and building again once
# after an attempt that fails or stalls. An image builds in one to five minutes, but a package
# mirror that stopped answering once held a nightly's build for the job's whole hour. A second
# attempt reuses the layers the first finished.
#
#   build-image.sh <docker build arguments>...
#
# NGN_IMAGE_ATTEMPT_SECONDS sets each attempt's limit (900 by default).
set -uo pipefail
[ $# -gt 0 ] || { echo "build-image.sh: no docker build arguments" >&2; exit 2; }
limit="${NGN_IMAGE_ATTEMPT_SECONDS:-900}"

for attempt in 1 2; do
  docker build "$@" &
  build=$!
  # Stops the attempt at the limit. Killed with its sleep once the build ends first.
  ( sleep "$limit" && kill -TERM "$build" 2>/dev/null ) &
  watcher=$!
  wait "$build"
  status=$?
  pkill -P "$watcher" 2>/dev/null
  kill "$watcher" 2>/dev/null
  wait "$watcher" 2>/dev/null
  [ "$status" -eq 0 ] && exit 0
  echo "::warning::docker build attempt $attempt failed or ran past ${limit}s (status $status)"
done
exit 1
