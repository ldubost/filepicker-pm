#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$ROOT_DIR/.run"
mkdir -p "$RUN_DIR"

start_one() {
  local app="$1"
  local port="$2"
  local pid_file="$RUN_DIR/${app}.pid"
  local log_file="/tmp/filepicker-${app}-${port}.log"

  if [[ -f "$pid_file" ]]; then
    local pid
    pid="$(cat "$pid_file")"
    if kill -0 "$pid" 2>/dev/null; then
      printf "%s already running on port %s (pid %s)\n" "$app" "$port" "$pid"
      return
    fi
    rm -f "$pid_file"
  fi

  nohup env APP_DIR="$app" PORT="$port" node "$ROOT_DIR/server.js" </dev/null >"$log_file" 2>&1 &
  local pid=$!
  echo "$pid" >"$pid_file"
  sleep 0.2
  if kill -0 "$pid" 2>/dev/null; then
    printf "Started %s on http://127.0.0.1:%s/ (pid %s)\n" "$app" "$port" "$pid"
  else
    printf "Failed to start %s on port %s (see %s)\n" "$app" "$port" "$log_file"
    rm -f "$pid_file"
    return 1
  fi
}

start_one cryptpad 7001
start_one webmail 7002
start_one xwiki 7003

printf "\nOpen apps:\n"
printf '%s\n' "- CryptPad: http://127.0.0.1:7001/"
printf '%s\n' "- Webmail:  http://127.0.0.1:7002/"
printf '%s\n' "- XWiki:    http://127.0.0.1:7003/"
