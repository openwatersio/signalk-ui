#!/bin/bash
# Reads the files a pull request changes, and says whether the browser and plugin tests have anything to test in it.
# These are only used by the native apps or the demo, or only read by people. Anything else counts, and so does an empty list, since that means the list went wrong.
others='ios/|android/|docs/|demo/|CONTRIBUTING\.md$'
others+='|scripts/(release/|ci-mac/|test-logs/(gradle|xcode|follow)\.mjs$|(start|slim)-simulator\.sh$|secure-proxy\.mjs$|native\.mjs$|ios-runs\.(test\.)?mjs$|affects-native\.(sh|test\.mjs)$)'
others+='|\.github/(actionlint\.yaml|workflows/(demo|native|nightly|ios-app|older-ios-runs|tester-notes)\.yml|workflows/actions\.lock)$'
files=$(cat)
if [ -z "$files" ]; then echo true; exit; fi
printf '%s\n' "$files" | grep -qvE "^($others)"
# 1 is the only answer that means every file matched. Others mean that grep failed.
if [ $? = 1 ]; then echo false; else echo true; fi
