#!/usr/bin/env bash
# First-time HM admin panel installation. Does not change existing game service.
set -Eeuo pipefail
umask 077
DOMAIN=admin.wipgame.ru
VPS_IP=194.147.114.248
DB=hm_qa_test
DB_ROLE=hm_analytics_app
SERVICE=hm-analytics.service
ROOT=/opt/hm-analytics
BACKUP_DIR=/var/backups/hm-analytics
SITE=/etc/nginx/sites-available/hm-analytics
SITE_LINK=/etc/nginx/sites-enabled/hm-analytics
RATE=/etc/nginx/conf.d/hm-analytics-rate.conf
PROXY=/etc/nginx/snippets/hm-analytics-proxy.conf
UNIT=/etc/systemd/system/hm-analytics.service
REPO=https://github.com/zaymozay-sys/world-in-pieces.git
BRANCH=dev/hm-3.0.2-save-safety
CERTBOT_EMAIL="$(printenv CERTBOT_EMAIL || true)"
nginx_installed=0
service_installed=0
log(){ printf '[HM analytics] %s\n' "$*"; }
die(){ log "ERROR: $*" >&2; exit 1; }
rollback(){
  log 'Installation failed; reverting ONLY newly added Nginx/systemd entries.' >&2
  if (( service_installed )); then
    systemctl disable --now "$SERVICE" >/dev/null 2>&1 || true
    rm -f "$UNIT"
    systemctl daemon-reload || true
  fi
  if (( nginx_installed )); then
    rm -f "$SITE_LINK" "$SITE" "$RATE" "$PROXY"
    if nginx -t >/dev/null 2>&1; then systemctl reload nginx || true; fi
  fi
  if [[ -L "$ROOT/current" ]]; then rm -f "$ROOT/current"; fi
  log "Database changes are additive and NOT automatically reversed. Full pre-migration backup: $backup" >&2
}
[[ $EUID -eq 0 ]] || die 'Run with sudo bash'
[[ -f "$(dirname "$(readlink -f "$0")")/nginx-admin.conf" ]] || die 'Run from a complete repository checkout'
[[ ! -e "$SITE" && ! -L "$SITE_LINK" && ! -e "$UNIT" && ! -e "$RATE" && ! -e "$PROXY" && ! -e "$ROOT/current" ]] || die 'Existing admin installation detected: use update-hm-analytics.sh'
for c in git node npm nginx systemctl runuser psql pg_dump getent awk grep curl; do
  command -v "$c" >/dev/null 2>&1 || die "Missing dependency: $c"
done
NODE_BIN="$(command -v node)"
[[ "$NODE_BIN" = /* && -x "$NODE_BIN" ]] || die 'Node.js executable must have an absolute path'
[[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -ge 20 ]] || die 'Node.js >=20 is required; refusing to replace the game Node.js'
systemctl is-active --quiet nginx || die 'Nginx must be running already'
runuser -u postgres -- psql -d "$DB" -Atqc "SELECT to_regclass('hm_hero_v1.characters')" | grep -qx 'hm_hero_v1.characters' || die 'Existing isolated HM database/table not found; no databases will be created or replaced'
if nginx -T 2>&1 | grep -Eq 'server_name[[:space:]]+admin\.wipgame\.ru([[:space:];]|$)'; then
  die 'Nginx already serves admin.wipgame.ru; refusing to overwrite configuration'
fi
getent ahostsv4 "$DOMAIN" | awk '{print $1}' | grep -qx "$VPS_IP" || die "Set DNS A record: admin -> $VPS_IP before installing"
if [[ -z "$CERTBOT_EMAIL" ]]; then
  log 'No CERTBOT_EMAIL given: certificate will be requested without registration email.'
fi
[[ -r /dev/tty ]] || die 'Interactive terminal required to set first admin password'
read -r -p 'Initial admin login (a-z, 0-9, dot, underscore, hyphen): ' ADMIN_LOGIN </dev/tty
[[ "$ADMIN_LOGIN" =~ ^[a-z0-9_.-]{3,64}$ ]] || die 'Invalid admin login'
read -r -s -p 'Admin password (at least 16 UTF-8 bytes): ' ADMIN_PASSWORD </dev/tty
printf '\n'
read -r -s -p 'Repeat admin password: ' ADMIN_REPEAT </dev/tty
printf '\n'
[[ "$ADMIN_PASSWORD" == "$ADMIN_REPEAT" ]] || die 'Passwords differ'
[[ "$(printf %s "$ADMIN_PASSWORD" | wc -c)" -ge 16 ]] || die 'Password is too short'
unset ADMIN_REPEAT
if ! command -v certbot >/dev/null 2>&1 || ! certbot plugins 2>/dev/null | grep -qi nginx; then
  log 'Installing Certbot without upgrading Node.js or the existing game.'
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends certbot python3-certbot-nginx
fi
install -d -m 0755 "$ROOT" "$ROOT/releases"
install -d -m 0700 -o postgres -g postgres "$BACKUP_DIR"
backup="$BACKUP_DIR/hm-qa-before-admin-$(date -u +%Y%m%dT%H%M%SZ).dump"
runuser -u postgres -- pg_dump -Fc --no-owner -f "$backup" "$DB"
log "Full database backup completed: $backup"
success=0
trap 'if [[ "$success" != 1 ]]; then rollback; fi' EXIT
release="$ROOT/releases/$(date -u +%Y%m%dT%H%M%SZ)-install"
git clone --depth 1 --single-branch --branch "$BRANCH" "$REPO" "$release"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund --prefix "$release/server"
for f in server/accounts/hm-analytics.sql server/accounts/hm-analytics-auth.sql server/accounts/hm-analytics-service.cjs admin-analytics/index.html; do
  [[ -s "$release/$f" ]] || die "Missing release file $f"
done
runuser -u postgres -- psql -v ON_ERROR_STOP=1 -d "$DB" -f "$release/server/accounts/hm-analytics.sql"
runuser -u postgres -- psql -v ON_ERROR_STOP=1 -d "$DB" -f "$release/server/accounts/hm-analytics-auth.sql"
id "$DB_ROLE" >/dev/null 2>&1 || useradd --system --user-group --home-dir /nonexistent --shell /usr/sbin/nologin "$DB_ROLE"
runuser -u postgres -- psql -v ON_ERROR_STOP=1 -d "$DB" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='hm_analytics_app') THEN
   CREATE ROLE hm_analytics_app LOGIN;
 END IF;
END $$;
GRANT CONNECT ON DATABASE hm_qa_test TO hm_analytics_app;
GRANT USAGE ON SCHEMA hm_hero_v1,hm_analytics TO hm_analytics_app;
GRANT SELECT ON hm_hero_v1.characters TO hm_analytics_app;
GRANT SELECT,INSERT,UPDATE ON hm_analytics.characters TO hm_analytics_app;
GRANT SELECT,INSERT ON hm_analytics.notes,hm_analytics.events,hm_analytics.admin_audit TO hm_analytics_app;
GRANT SELECT ON hm_analytics.admin_users TO hm_analytics_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON hm_analytics.admin_sessions TO hm_analytics_app;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA hm_analytics TO hm_analytics_app;
SQL
runuser -u "$DB_ROLE" -- psql -d "$DB" -Atqc "SELECT count(*) FROM hm_analytics.admin_users" >/dev/null
runuser -u postgres -- psql -v ON_ERROR_STOP=1 -d "$DB" -c 'INSERT INTO hm_analytics.characters(account_id) SELECT account_id FROM hm_hero_v1.characters ON CONFLICT(account_id) DO NOTHING'
printf '%s\n' "$ADMIN_PASSWORD" | runuser -u postgres -- "$NODE_BIN" "$release/tools/hm-analytics-admin-user.cjs" "$ADMIN_LOGIN"
unset ADMIN_PASSWORD
ln -s "$release" "$ROOT/current"
install -d -m 0755 /etc/nginx/snippets
nginx_installed=1
install -m 0644 "$release/ops/hm-analytics/nginx-rate.conf" "$RATE"
install -m 0644 "$release/ops/hm-analytics/nginx-proxy.conf" "$PROXY"
install -m 0644 "$release/ops/hm-analytics/nginx-admin.conf" "$SITE"
ln -s "$SITE" "$SITE_LINK"
nginx -t
sed "s@/usr/bin/node@$NODE_BIN@" "$release/ops/hm-analytics/hm-analytics.service" > "$UNIT"
chmod 0644 "$UNIT"
service_installed=1
systemctl daemon-reload
systemctl enable --now "$SERVICE"
for n in 1 2 3 4 5; do
  code="$(curl -sS --max-time 3 -o /dev/null -w '%{http_code}' -H "Host: $DOMAIN" http://127.0.0.1:18145/api/analytics/summary || true)"
  if [[ "$code" == 403 ]]; then break; fi
  sleep 1
done
[[ "$code" == 403 ]] || die "API not accepting connections securely (HTTP $code). Inspect journalctl -u $SERVICE"
systemctl reload nginx
if [[ -n "$CERTBOT_EMAIL" ]]; then
  certbot --nginx --non-interactive --agree-tos --email "$CERTBOT_EMAIL" --redirect -d "$DOMAIN"
else
  certbot --nginx --non-interactive --agree-tos --register-unsafely-without-email --redirect -d "$DOMAIN"
fi
nginx -t
systemctl reload nginx
curl -fsS --max-time 10 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/" | grep -q 'Центр управления' || die 'HTTPS frontend verification failed'
success=1
trap - EXIT
log "Ready: https://$DOMAIN/"
log "Database backup: $backup"
log "Game Nginx sites and the 18144 game service were not modified."
