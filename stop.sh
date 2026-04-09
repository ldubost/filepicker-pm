#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$ROOT_DIR/.run"

stop_one() {
  local app="$1"
  local pid_file="$RUN_DIR/${app}.pid"

  if [[ ! -f "$pid_file" ]]; then
    printf "%s is not tracked (no pid file).\n" "$app"
    return
  fi

  local pid
  pid="$(cat "$pid_file")"
  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid"
    printf "Stopped %s (pid %s)\n" "$app" "$pid"
  else
    printf "%s pid %s not running\n" "$app" "$pid"
  fi

  rm -f "$pid_file"
}

stop_one cryptpad
stop_one webmail
stop_one xwiki
