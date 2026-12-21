#!/usr/bin/env bash
# Upgrade only HM analytics. Preserves current game, analytics records and login accounts.
set -Eeuo pipefail
umask 077
ROOT=/opt/hm-analytics
DB=hm_qa_test
SERVICE=hm-analytics.service
REPO=https://github.com/zaymozay-sys/world-in-pieces.git
BRANCH=dev/hm-3.0.2-save-safety
BACKUP_DIR=/var/backups/hm-analytics
DOMAIN=admin.wipgame.ru
log(){ printf '[HM analytics update] %s\n' "$*"; }
die(){ log "ERROR: $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die 'Run as root'
[[ -L "$ROOT/current" ]] || die 'No installation found: run install-hm-analytics.sh first'
[[ -f /etc/systemd/system/hm-analytics.service ]] || die 'Managed systemd unit not found'
for c in git node npm runuser pg_dump curl systemctl nginx; do command -v "$c" >/dev/null || die "Missing $c"; done
previous="$(readlink -f "$ROOT/current")"
[[ -f "$previous/server/accounts/hm-analytics-service.cjs" ]] || die 'Invalid existing release'
install -d -m 0700 -o postgres -g postgres "$BACKUP_DIR"
backup="$BACKUP_DIR/hm-qa-before-admin-update-$(date -u +%Y%m%dT%H%M%SZ).dump"
runuser -u postgres -- pg_dump -Fc --no-owner -f "$backup" "$DB"
log "Full database backup: $backup"
switched=0
success=0
rollback(){
  if [[ "$success" == 1 ]]; then return; fi
  if [[ "$switched" == 1 ]]; then
    log 'Update failed; reverting analytics code to previous release.' >&2
    ln -s "$previous" "$ROOT/.current-rollback-$$"
    mv -Tf "$ROOT/.current-rollback-$$" "$ROOT/current"
    systemctl restart "$SERVICE" || true
  fi
  log "Original backup retained: $backup (SQL migrations are additive and not automatically reverted)." >&2
}
trap rollback EXIT
release="$ROOT/releases/$(date -u +%Y%m%dT%H%M%SZ)-update"
[[ ! -e "$release" ]] || die 'A release with this timestamp already exists; retry'
git clone --depth 1 --single-branch --branch "$BRANCH" "$REPO" "$release"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund --prefix "$release/server"
for file in server/accounts/hm-analytics.sql server/accounts/hm-analytics-auth.sql server/accounts/hm-analytics-service.cjs admin-analytics/index.html; do
  [[ -s "$release/$file" ]] || die "Missing $file"
done
for file in server/accounts/hm-analytics-service.cjs server/accounts/hm-analytics-http.cjs tools/hm-analytics-admin-user.cjs admin-analytics/admin.js; do
  node --check "$release/$file"
done
runuser -u postgres -- psql -v ON_ERROR_STOP=1 -d "$DB" -f "$release/server/accounts/hm-analytics.sql"
runuser -u postgres -- psql -v ON_ERROR_STOP=1 -d "$DB" -f "$release/server/accounts/hm-analytics-auth.sql"
nginx -t
ln -s "$release" "$ROOT/.current-next-$$"
mv -Tf "$ROOT/.current-next-$$" "$ROOT/current"
switched=1
systemctl restart "$SERVICE"
for n in 1 2 3 4 5; do
  code="$(curl -sS --max-time 3 -o /dev/null -w '%{http_code}' -H "Host: $DOMAIN" http://127.0.0.1:18145/api/analytics/summary || true)"
  if [[ "$code" == 403 ]]; then break; fi
  sleep 1
done
[[ "$code" == 403 ]] || die "New API failed auth smoke test (HTTP $code)"
curl -fsS --max-time 10 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/" | grep -q 'Центр управления' || die 'HTTPS front-end smoke test failed'
success=1
log "Updated analytics to $(git -C "$release" rev-parse --short HEAD)"
log "Previous release remains at $previous for recovery."
log "Game service and save data left untouched."
