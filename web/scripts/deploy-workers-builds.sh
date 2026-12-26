#!/usr/bin/env bash
set -euo pipefail
[[ "${WORKERS_CI:-}" == 1 ]] || exit 1
[[ "${WORKERS_CI_BRANCH:-}" == main ]] || exit 1
VOID_DEPLOY_RETRIES=2
VOID_DEPLOY_RETRY_WAIT_SECONDS=150
log=$(mktemp)
trap 'rm -f "$log"' EXIT
total=$((VOID_DEPLOY_RETRIES + 1))
for attempt in $(seq 1 "$total"); do
  echo "== void deploy attempt $attempt/$total"
  if bunx void deploy --platform cloudflare 2>&1 | tee "$log"; then
    exit 0
  fi
  flat=$(sed 's/\x1b\[[0-9;]*m//g' "$log" | tr -s '[:space:]' ' ')
  reason=""
  case "$flat" in
    *"could not verify which Worker Version would supply inherited secrets"*) reason="inheritance-source-unavailable" ;;
    *"the active Worker Version is not the latest upload"*) reason="inheritance-source-changed" ;;
    *"trigger synchronization failed"*"Live now: unknown"*) reason="triggers-failed (Live now: unknown)" ;;
  esac
  if [ -z "$reason" ]; then
    echo "ERROR void deploy failed with an error that is not retried"
    exit 1
  fi
  if [ "$attempt" -ge "$total" ]; then
    echo "ERROR void deploy failed with $reason after $total attempts"
    exit 1
  fi
  echo "WARNING void deploy failed with $reason (attempt $attempt/$total); retrying in ${VOID_DEPLOY_RETRY_WAIT_SECONDS}s"
  sleep "$VOID_DEPLOY_RETRY_WAIT_SECONDS"
done
