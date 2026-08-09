#!/usr/bin/with-contenv bashio
set -euo pipefail

readonly APP_DIR="/app"
readonly HOST="0.0.0.0"
readonly PORT="8765"
readonly ACCESS_MODE="lan"
readonly PROGRESS_DB_PATH="/data/progress.sqlite3"

learning_root="$(bashio::config 'learning_root')"

if [[ -z "${learning_root}" ]]; then
  bashio::log.error "The learning_root option is empty. Set it to a mounted learning directory such as /share/ha-learning-web-app/learning."
  exit 1
fi

if [[ ! -d "${learning_root}" ]]; then
  bashio::log.error "Learning content directory not found: ${learning_root}"
  exit 1
fi

bashio::log.info "Starting HA Learning Web App"
bashio::log.info "Learning root: ${learning_root}"
bashio::log.info "Bind address: ${HOST}:${PORT}"
bashio::log.info "Access mode: ${ACCESS_MODE}"
bashio::log.info "Progress DB: ${PROGRESS_DB_PATH}"

exec python3 "${APP_DIR}/server.py" \
  --host "${HOST}" \
  --port "${PORT}" \
  --access "${ACCESS_MODE}" \
  --learning-root "${learning_root}" \
  --app-dir "${APP_DIR}" \
  --progress-db "${PROGRESS_DB_PATH}"
