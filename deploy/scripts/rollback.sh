#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# DMS UNIVBI — Instant Atomic Rollback Script
# Usage:
#   bash rollback.sh /var/www/dms-univbi [TARGET_RELEASE_NAME] [pm2|systemd]
# ==============================================================================

DEPLOY_PATH="${1:-${DEPLOY_PATH:-/var/www/dms-univbi}}"
TARGET_RELEASE_NAME="${2:-}"
PROCESS_MANAGER="${3:-${PROCESS_MANAGER:-pm2}}"

RELEASES_DIR="${DEPLOY_PATH}/releases"
SHARED_DIR="${DEPLOY_PATH}/shared"
CURRENT_LINK="${DEPLOY_PATH}/current"

read_env_value() {
  local key="$1"
  local env_file="$2"
  if [[ -f "${env_file}" ]]; then
    (grep -E "^[[:space:]]*${key}=" "${env_file}" || true) | tail -n 1 | cut -d'=' -f2- | tr -d '\r' | sed -E 's/^[[:space:]]*["'\'']?|["'\'']?[[:space:]]*$//g'
  fi
}

API_PORT="${API_PORT:-$(read_env_value API_PORT "${SHARED_DIR}/.env")}"
WEB_PORT="${WEB_PORT:-$(read_env_value WEB_PORT "${SHARED_DIR}/.env")}"
API_PORT="${API_PORT:-4001}"
WEB_PORT="${WEB_PORT:-3001}"

log() {
  printf '[%s] [rollback] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

fail() {
  printf '[%s] [rollback:ERROR] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
  exit 1
}

CURRENT_TARGET=""
if [[ -L "${CURRENT_LINK}" ]]; then
  CURRENT_TARGET="$(readlink -f "${CURRENT_LINK}" || true)"
fi

if [[ -z "${TARGET_RELEASE_NAME}" ]]; then
  mapfile -t RELEASES < <(find "${RELEASES_DIR}" -mindepth 1 -maxdepth 1 -type d | sort -r)
  TARGET_DIR=""
  for dir in "${RELEASES[@]}"; do
    if [[ "$(readlink -f "${dir}")" != "${CURRENT_TARGET}" ]]; then
      TARGET_DIR="${dir}"
      break
    fi
  done
  if [[ -z "${TARGET_DIR}" ]]; then
    fail "No previous release found in ${RELEASES_DIR} to roll back to."
  fi
else
  TARGET_DIR="${RELEASES_DIR}/${TARGET_RELEASE_NAME}"
  if [[ ! -d "${TARGET_DIR}" ]]; then
    fail "Specified rollback release does not exist: ${TARGET_DIR}"
  fi
fi

log "Rolling back ${CURRENT_LINK} from '${CURRENT_TARGET:-none}' to '${TARGET_DIR}'..."
TMP_LINK="${DEPLOY_PATH}/.current_rollback_${RANDOM}"
ln -sfn "${TARGET_DIR}" "${TMP_LINK}"
mv -Tf "${TMP_LINK}" "${CURRENT_LINK}"

if [[ "${PROCESS_MANAGER}" == "pm2" ]]; then
  DEPLOY_PATH="${DEPLOY_PATH}" pm2 startOrReload "${CURRENT_LINK}/deploy/ecosystem.config.cjs" --update-env
  pm2 save
elif [[ "${PROCESS_MANAGER}" == "systemd" ]]; then
  sudo systemctl restart dms-api dms-web dms-worker
else
  fail "Unsupported PROCESS_MANAGER='${PROCESS_MANAGER}'"
fi

log "Verifying health endpoints after rollback..."
for _ in $(seq 1 15); do
  if curl -fsS --max-time 3 "http://127.0.0.1:${API_PORT}/health/ready" >/dev/null 2>&1 && \
     curl -fsS --max-time 3 "http://127.0.0.1:${WEB_PORT}/health/live" >/dev/null 2>&1; then
    log "Rollback to $(basename "${TARGET_DIR}") succeeded and passed health checks."
    exit 0
  fi
  sleep 2
done

fail "Health check failed after rollback to $(basename "${TARGET_DIR}")!"

