#!/bin/bash
# Reads the files a change touches, and says whether the tests of the app named, ios or android, have anything to test in it.
app=$1
case $app in
  # The iOS app is tested against the servers that server.mjs starts.
  ios) tested='ios/|\.github/workflows/(native|ios-app)\.yml$|scripts/(affects-native\.sh|server\.mjs|ci-mac/find\.sh)$|mise\.toml$' ;;
  android) tested='android/|\.github/workflows/native\.yml$|scripts/affects-native\.sh$' ;;
  *) echo "Usage: scripts/affects-native.sh ios|android" >&2; exit 2 ;;
esac
# Only the ones beside the app's code. Its tests read the contract folder's, and Xcode copies any in ios/SignalK into the app.
unread="$app/([^/]+\.md|\.gitignore)$"
files=$(cat)
# An empty list means that it went wrong, so it counts.
if [ -z "$files" ]; then echo true; exit; fi
rest=$(printf '%s\n' "$files" | grep -vE "^($unread)")
# 1 only means that no line is left. Above that, grep failed.
if [ $? -gt 1 ]; then echo true; exit; fi
printf '%s\n' "$rest" | grep -qE "^\"?($tested)"
if [ $? = 1 ]; then echo false; else echo true; fi
