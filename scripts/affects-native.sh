#!/bin/bash
# Reads the files a change touches, and says whether the tests of the app named, ios or android, have anything to test in it.
# With "list" after the app, it prints those files instead.
app=$1
case $app in
  # The iOS app is tested against the servers that server.mjs starts, at the version in test/signalk-server.
  ios) tested='ios/|\.github/workflows/(native|ios-app)\.yml$|scripts/(affects-native\.sh|(start|slim)-simulator\.sh|server\.mjs|secure-proxy\.mjs|ci-mac/find\.sh|test-logs/(xcode|follow|log|usage)\.mjs)$|test/signalk-server/|mise\.toml$' ;;
  android) tested='android/|\.github/workflows/native\.yml$|scripts/(affects-native\.sh|test-logs/(gradle|follow|log|usage)\.mjs)$|mise\.toml$' ;;
  *) echo "Usage: scripts/affects-native.sh ios|android [list]" >&2; exit 2 ;;
esac
# Only the ones beside the app's code. Its tests read the contract folder's, and Xcode copies any in ios/SignalK into the app.
unread="$app/([^/]+\.md|\.gitignore)$"
files=$(cat)
if [ "$2" = list ]; then
  # Ends with 1 when none count, and with more when a search failed.
  rest=$(printf '%s\n' "$files" | grep -vE "^($unread)")
  if [ $? -gt 1 ]; then exit 2; fi
  printf '%s\n' "$rest" | grep -E "^\"?($tested)"
  exit
fi
# An empty list means that it went wrong, so it counts.
if [ -z "$files" ]; then echo true; exit; fi
rest=$(printf '%s\n' "$files" | grep -vE "^($unread)")
# 1 only means that no line is left. Above that, grep failed.
if [ $? -gt 1 ]; then echo true; exit; fi
printf '%s\n' "$rest" | grep -qE "^\"?($tested)"
if [ $? = 1 ]; then echo false; else echo true; fi
