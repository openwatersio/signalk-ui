#!/bin/bash
# Waits for one of our Macs to take a job, and says which label to send it to. Without a label, GitHub's Macs do it.
#   LABEL     what a Mac puts on the commit when it is ready
#   COMMIT    the commit it puts that on
#   LINE      how many seconds to wait in line at most. The job that runs this has to be allowed longer
# A Mac that is busy puts "$LABEL-line" there, and again every three minutes, so one that went away goes quiet.
set -euo pipefail
quiet=${ANSWER:-180} pause=${PAUSE:-10} last='' heard=$SECONDS
until=$((SECONDS + ${LINE:-10800}))
while :; do
  # The newest comes first.
  found=$(gh api "repos/$GITHUB_REPOSITORY/commits/$COMMIT/statuses?per_page=100" --jq '.[] | "\(.context) \(.id)"') || {
    # GitHub sometimes fails to answer, or refuses for up to an hour. That doesn't mean the Mac went quiet.
    found=
    [ -z "$last" ] || heard=$SECONDS
  }
  if grep -qE "^$LABEL " <<< "$found"; then
    echo "label=$LABEL" | tee -a "$GITHUB_OUTPUT"
    exit
  fi
  line=$(grep -m 1 "^$LABEL-line " <<< "$found" || true)
  if [ -n "$line" ] && [ "$line" != "$last" ]; then
    [ -n "$last" ] || echo "Our Mac is busy. This is in line for it."
    # Every job in this repository shares one hourly limit on questions to GitHub.
    last=$line heard=$SECONDS quiet=${SILENCE:-600} pause=${PAUSE:-60}
  fi
  if [ $((SECONDS - heard)) -ge "$quiet" ] || [ "$SECONDS" -ge "$until" ]; then
    echo "None of our Macs is free, so GitHub's will do it."
    exit
  fi
  sleep "$pause"
done
