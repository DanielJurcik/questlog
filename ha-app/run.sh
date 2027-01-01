#!/bin/sh
# Starts QuestLog inside the Home Assistant App container.
# Everything that must survive restarts and be backed up lives in /data.
set -eu

DATA_DIR="${DATA_DIR:-/data}"
APP_DIR="${APP_DIR:-/app}"
OPTIONS="$DATA_DIR/options.json"
SECRET_FILE="$DATA_DIR/jwt_secret"

mkdir -p "$DATA_DIR"

# Login secret: generated once, kept with the data (so backups restore working logins).
if [ ! -s "$SECRET_FILE" ]; then
  (umask 077 && head -c 48 /dev/urandom | base64 | tr -d '\n' > "$SECRET_FILE")
  echo "[questlog] Generated a new login secret"
fi
JWT_SECRET="$(cat "$SECRET_FILE")"
export JWT_SECRET

export DATABASE_PATH="${DATABASE_PATH:-$DATA_DIR/questlog.db}"

# App options from the Home Assistant UI.
option() {
  [ -f "$OPTIONS" ] && node -e "const v = require(process.argv[1])[process.argv[2]]; if (v !== undefined) process.stdout.write(String(v))" "$OPTIONS" "$1" || true
}
LOG_LEVEL="$(option log_level)"
[ "$LOG_LEVEL" = "warning" ] && LOG_LEVEL="warn"
export LOG_LEVEL="${LOG_LEVEL:-warn}"
[ "$(option api_docs)" = "true" ] && export API_DOCS=true || export API_DOCS=false

echo "[questlog] Starting on port ${PORT:-8080} (log level $LOG_LEVEL)"
# Lite mode + a small young-generation heap keep memory around 80 MB.
exec node --lite-mode --max-semi-space-size=1 "$APP_DIR/server.mjs"
