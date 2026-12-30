#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
sim="${1:?Provide a booted simulator UDID}"
for host in expo plasma; do
  id="dev.ngnative.experiment.$host"
  maestro --device "$sim" test -e APP_ID="$id" scripts/plasma/counter.yaml
  dir="$(xcrun simctl get_app_container "$sim" "$id" data)"
  for i in {1..10}; do
    printf '%s %s ' "$host" "$i"
    cat "$dir/Documents/Tapped_${i}_times"
    echo
  done
  xcrun simctl io "$sim" screenshot "dist/$host-counter.png"
done
