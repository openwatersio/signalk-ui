#!/bin/bash
# Starts the simulator with this name, the one with the newest system if there are several, and prints its id. Waits until
# it can show notifications.
#
# On a slow Mac that comes minutes after it has started, and more than 20 if tests are already running. Until then, it
# leaves an app that asks to send notifications without an answer.
set -euo pipefail
id=$(xcrun simctl list devices available -j | jq -r --arg name "$1" '
  [.devices | to_entries[] | (.key | capture("\\.iOS-(?<version>[0-9-]+)")) as $system | .value[]
  | select(.name == $name) | {udid, version: ($system.version | split("-") | map(tonumber? // 0))}]
  | max_by(.version).udid // empty')
[ -n "$id" ] || { echo "There is no simulator called $1." >&2; exit 1; }
xcrun simctl boot "$id"
began=$SECONDS
while [ $((SECONDS - began)) -lt 900 ]; do
  # The system's own apps get their notifications set up first, and it says so.
  log=$(xcrun simctl spawn "$id" log show --last 2m --info --style compact \
    --predicate 'process == "SpringBoard" AND category == "DataProviderFactory"' 2> /dev/null || true)
  if [[ $log == *'create data provider'* ]]; then
    echo "It can show notifications after $((SECONDS - began)) seconds." >&2
    echo "$id"
    exit
  fi
  sleep 5
done
echo "::warning::The simulator still can't show notifications after 15 minutes, so tests that need them will fail." >&2
echo "$id"
