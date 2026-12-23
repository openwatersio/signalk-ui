#!/bin/bash
# Reads the files a pull request changes, and says whether the browser and plugin tests have anything to test in it.
# These are only used by the native apps, or only read by people. Anything else counts, and so does an empty list, since that means the list went wrong.
others='ios/|android/|docs/|CONTRIBUTING\.md$'
others+='|scripts/(release/|ci-mac/|native\.mjs$)'
others+='|\.github/(actionlint\.yaml|workflows/(native|ios-app|nightly)\.yml|workflows/actions\.lock)$'
files=$(cat)
if [ -z "$files" ] || grep -qvE "^($others)" <<< "$files"; then echo true; else echo false; fi
