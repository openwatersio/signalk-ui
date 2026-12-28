#!/bin/bash
# Starts the simulator with this name, the one with the newest system if there are several, and prints its id. Waits until
# it can show notifications, and then until the Mac is calm.
#
# On a slow Mac that comes minutes after it has started, and more than 20 if tests are already running. Until then, it
# leaves an app that asks to send notifications without an answer.
set -euo pipefail
id=$(xcrun simctl list devices available -j | jq -r --arg name "$1" '
  [.devices | to_entries[] | (.key | capture("\\.iOS-(?<version>[0-9-]+)")) as $system | .value[]
  | select(.name == $name) | {udid, version: ($system.version | split("-") | map(tonumber? // 0))}]
  | max_by(.version).udid // empty')
[ -n "$id" ] || { echo "There is no simulator called $1." >&2; exit 1; }
recent=2m
# Fails if it is on already, and then the service can have started long ago.
if ! xcrun simctl boot "$id"; then
  xcrun simctl list devices booted | grep -qF "$id"
  recent=1d
fi

# Calm is when less than half of the processors' time was used in the last 10 seconds. A Mac that is too busy can keep the
# first test's first request from getting an answer in time.
calm_down() {
  local since=$SECONDS look idle
  while true; do
    # The first look has no time to measure.
    look=$(top -l 2 -s 10 -n 5 -o cpu -stats cpu,command | awk '/^Processes:/ { looks++ } looks == 2' || true)
    idle=$(awk '/^CPU usage:/ { print int($7) }' <<< "$look")
    idle=${idle:-0}
    echo "After $((SECONDS - since)) seconds: $((100 - idle))% of the processors used, load $(sysctl -n vm.loadavg)" >&2
    awk '/^%CPU/ { found = 1; next } found' <<< "$look" >&2
    if [ "$idle" -gt 50 ]; then
      echo "The Mac is calm after $((SECONDS - since)) seconds." >&2
      return
    fi
    if [ $((SECONDS - since)) -ge 290 ]; then
      echo "::warning::The Mac still isn't calm after 5 minutes. The tests run anyway." >&2
      return
    fi
  done
}

began=$SECONDS
while [ $((SECONDS - began)) -lt 600 ]; do
  # It answers apps from the moment it sets up those of the system, which it writes in its log.
  log=$(xcrun simctl spawn "$id" log show --last $recent --info --style compact \
    --predicate 'process == "SpringBoard" AND category == "DataProviderFactory"' 2>&1 || true)
  if [[ $log == *'create data provider'* ]]; then
    echo "It can show notifications after $((SECONDS - began)) seconds." >&2
    calm_down
    echo "$id"
    exit
  fi
  sleep 5
done
echo "::warning::The simulator still can't show notifications after 10 minutes, so tests that need them will fail." >&2
# Says so if its log can't be read.
echo "$log" | tail -3 >&2
echo "$id"
