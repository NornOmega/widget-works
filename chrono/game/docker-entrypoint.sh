#!/bin/sh
# Make the data folders on the volume writable by the unprivileged "node" user, then run as it.
set -e
for dir in "$DAILY_DIR" "$METRICS_DIR"; do
  if [ -n "$dir" ]; then
    mkdir -p "$dir"
    chown -R node:node "$dir"
  fi
done
exec su-exec node "$@"
