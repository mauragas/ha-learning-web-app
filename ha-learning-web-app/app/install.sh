#!/usr/bin/env bash
set -euo pipefail

APP_ID="ha-learning-web-app"
APP_NAME="HA Learning Web App"
LAN_URL_SCHEME="http"
SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(cd -- "${SCRIPT_DIR}/../.." && pwd)
LAUNCHER_PATH="${SCRIPT_DIR}/launcher.py"
ICON_SOURCE_PATH="${SCRIPT_DIR}/icon.svg"
BIN_DIR="${HOME}/.local/bin"
APPLICATIONS_DIR="${HOME}/.local/share/applications"
APP_DATA_DIR="${HOME}/.local/share/${APP_ID}"
ICON_DIR="${HOME}/.local/share/icons/hicolor/scalable/apps"
SYSTEMD_USER_DIR="${HOME}/.config/systemd/user"
WRAPPER_PATH="${BIN_DIR}/${APP_ID}"
DESKTOP_ENTRY_PATH="${APPLICATIONS_DIR}/${APP_ID}.desktop"
ICON_TARGET_PATH="${ICON_DIR}/${APP_ID}.svg"
PROGRESS_DB_PATH="${APP_DATA_DIR}/progress.sqlite3"
SYSTEMD_SERVICE_PATH="${SYSTEMD_USER_DIR}/${APP_ID}.service"

get_desktop_dir() {
  if command -v xdg-user-dir >/dev/null 2>&1; then
    local detected_dir
    detected_dir=$(xdg-user-dir DESKTOP 2>/dev/null || true)
    if [[ -n "${detected_dir}" ]]; then
      printf '%s\n' "${detected_dir}"
      return
    fi
  fi

  printf '%s\n' "${HOME}/Desktop"
}

ensure_required_files() {
  if [[ ! -f "${LAUNCHER_PATH}" ]]; then
    printf 'Error: launcher not found at %s\n' "${LAUNCHER_PATH}" >&2
    exit 1
  fi

  if [[ ! -f "${ICON_SOURCE_PATH}" ]]; then
    printf 'Error: icon not found at %s\n' "${ICON_SOURCE_PATH}" >&2
    exit 1
  fi

  if ! command -v python3 >/dev/null 2>&1; then
    printf 'Error: python3 is required but was not found on PATH.\n' >&2
    exit 1
  fi
}

write_wrapper() {
  local escaped_repo_root
  local escaped_progress_db_path
  escaped_repo_root=$(printf '%q' "${REPO_ROOT}")
  escaped_progress_db_path=$(printf '%q' "${PROGRESS_DB_PATH}")

  cat >"${WRAPPER_PATH}" <<EOF
#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT=${escaped_repo_root}

if [[ ! -d "\${REPO_ROOT}" ]]; then
  printf 'Error: repository checkout not found at %s\n' "\${REPO_ROOT}" >&2
  exit 1
fi

exec python3 "\${REPO_ROOT}/ha-learning-web-app/app/launcher.py" --repo-root "\${REPO_ROOT}" --progress-db ${escaped_progress_db_path} "\$@"
EOF

  chmod +x "${WRAPPER_PATH}"
}

write_systemd_service() {
  cat >"${SYSTEMD_SERVICE_PATH}" <<EOF
[Unit]
Description=${APP_NAME} LAN web server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${REPO_ROOT}
Environment=PYTHONUNBUFFERED=1
ExecStart=/usr/bin/env python3 "${SCRIPT_DIR}/server.py" --repo-root "${REPO_ROOT}" --app-dir "${SCRIPT_DIR}" --host 0.0.0.0 --port 8765 --access lan --progress-db "${PROGRESS_DB_PATH}"
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
EOF
}

write_desktop_entry() {
  cat >"${DESKTOP_ENTRY_PATH}" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=${APP_NAME}
Comment=Browse and practice markdown study notes over your local network
Exec=${WRAPPER_PATH}
Icon=${ICON_TARGET_PATH}
Terminal=false
Categories=Education;Development;
Keywords=home-assistant;learning;study;markdown;notes;
StartupNotify=true
EOF

  chmod +x "${DESKTOP_ENTRY_PATH}"
}

install_desktop_shortcut() {
  local desktop_dir desktop_shortcut_path
  desktop_dir=$(get_desktop_dir)
  desktop_shortcut_path="${desktop_dir}/${APP_NAME}.desktop"

  mkdir -p -- "${desktop_dir}"
  cp -- "${DESKTOP_ENTRY_PATH}" "${desktop_shortcut_path}"
  chmod +x "${desktop_shortcut_path}"

  if command -v gio >/dev/null 2>&1; then
    gio set "${desktop_shortcut_path}" metadata::trusted true >/dev/null 2>&1 || true
  fi

  printf 'Desktop shortcut: %s\n' "${desktop_shortcut_path}"
}

refresh_desktop_database() {
  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "${APPLICATIONS_DIR}" >/dev/null 2>&1 || true
  fi
}

enable_linger_if_available() {
  if ! command -v loginctl >/dev/null 2>&1; then
    return
  fi

  if ! loginctl enable-linger "$(id -un)" >/dev/null 2>&1; then
    printf 'Warning: could not enable user lingering automatically. The service will still start on login, and full boot-start may require: sudo loginctl enable-linger %s\n' "$(id -un)" >&2
  fi
}

enable_systemd_user_service() {
  if ! command -v systemctl >/dev/null 2>&1; then
    printf 'Warning: systemctl not found. Installed the service file but did not enable it.\n' >&2
    return
  fi

  if ! systemctl --user daemon-reload; then
    printf 'Warning: failed to reload the user systemd daemon. Service file was written to %s\n' "${SYSTEMD_SERVICE_PATH}" >&2
    return
  fi

  if ! systemctl --user enable --now "${APP_ID}.service"; then
    printf 'Warning: failed to enable or start %s. Start it later with: systemctl --user enable --now %s.service\n' "${APP_NAME}" "${APP_ID}" >&2
    return
  fi

  if ! systemctl --user restart "${APP_ID}.service"; then
    printf 'Warning: failed to restart %s after reinstall. Restart it later with: systemctl --user restart %s.service\n' "${APP_NAME}" "${APP_ID}" >&2
  fi
}

detect_private_lan_address() {
  local address
  for address in $(hostname -I 2>/dev/null || true); do
    case "${address}" in
      10.*|192.168.*|172.1[6-9].*|172.2[0-9].*|172.3[0-1].*)
        printf '%s\n' "${address}"
        return 0
        ;;
      *)
        continue
        ;;
    esac
  done

  return 1
}

main() {
  ensure_required_files

  mkdir -p -- "${BIN_DIR}" "${APPLICATIONS_DIR}" "${APP_DATA_DIR}" "${ICON_DIR}" "${SYSTEMD_USER_DIR}"
  cp -- "${ICON_SOURCE_PATH}" "${ICON_TARGET_PATH}"
  write_wrapper
  write_desktop_entry
  write_systemd_service
  install_desktop_shortcut
  refresh_desktop_database
  enable_linger_if_available
  enable_systemd_user_service

  printf 'Installed %s\n' "${APP_NAME}"
  printf 'Launcher: %s\n' "${WRAPPER_PATH}"
  printf 'Menu entry: %s\n' "${DESKTOP_ENTRY_PATH}"
  printf 'Icon: %s\n' "${ICON_TARGET_PATH}"
  printf 'Progress DB: %s\n' "${PROGRESS_DB_PATH}"
  printf 'Systemd service: %s\n' "${SYSTEMD_SERVICE_PATH}"
  printf '\n'
  printf 'Open the app from the desktop shortcut or run:\n'
  printf '  %s\n' "${WRAPPER_PATH}"

  if lan_address=$(detect_private_lan_address); then
    printf 'Private LAN URL (HTTP only on trusted networks): %s://%s:8765\n' "${LAN_URL_SCHEME}" "${lan_address}"
  else
    printf 'Private LAN URL (HTTP only on trusted networks): %s://<this-computer-private-ip>:8765\n' "${LAN_URL_SCHEME}"
  fi
}

main "$@"
