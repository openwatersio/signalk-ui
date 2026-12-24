#!/bin/bash
# Waits for one of our Macs to take a job, and says which label to send it to. Without a label, GitHub's Macs do it.
#   LABEL     what a Mac puts on the commit when it is ready
#   COMMIT    the commit it puts that on
#   LINE      how many seconds to wait once in line
# A Mac that is busy puts "$LABEL-line" there, and "$LABEL-left" when it won't take the job after all.
set -euo pipefail
most=${ANSWER:-180}
began=$SECONDS
while :; do
  # The newest comes first. GitHub sometimes fails to answer, which says nothing about our Macs.
  found=$(gh api "repos/$GITHUB_REPOSITORY/commits/$COMMIT/statuses?per_page=100" --jq '.[].context') || found=
  if grep -qxF "$LABEL" <<< "$found"; then
    echo "label=$LABEL" | tee -a "$GITHUB_OUTPUT"
    exit
  fi
  case $(grep -m 1 -xE "$LABEL-(line|left)" <<< "$found" || true) in
    *-left) echo "Our Mac can't take it, so GitHub's will do it."; exit ;;
    *-line) [ "$most" = "${LINE:-2700}" ] || echo "Our Mac is busy. This is in line for it."; most=${LINE:-2700} ;;
  esac
  if [ $((SECONDS - began)) -ge "$most" ]; then echo "None of our Macs is free, so GitHub's will do it."; exit; fi
  sleep "${PAUSE:-10}"
done
