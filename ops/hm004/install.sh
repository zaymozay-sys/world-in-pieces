#!/bin/bash
set -Eeuo pipefail
umask 077
cd "$(dirname "$0")"
[[ $EUID == 0 ]]
LOCK=/run/hm-deploy.lock
mkdir "$LOCK" 2>/dev/null || { echo 'Другой установщик или обновление HM уже запущен.'; exit 1; }
trap 'rmdir "$LOCK" 2>/dev/null || true' EXIT
D=$(readlink -f /opt/hm-analytics/current)
A=$D/server/accounts
U=$D/admin-analytics
N=/opt/wip-runtime/node24/bin/node
H=/etc/systemd/system/hm-analytics.service.d
HC=$H/004.conf
ps(){ runuser -u postgres -- psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
app(){ runuser -u hm_analytics_app -- psql -XqAt -v ON_ERROR_STOP=1 wip_hm -c "$1"; }
systemctl is-active --quiet hm-analytics
for f in /etc/systemd/system/hm004-sync.{timer,service} /usr/local/sbin/hm004-sync "$HC"; do [[ ! -e $f ]]; done
for f in hm-*.cjs; do "$N" --check "$f"; test -f "$A/$f"; done
"$N" --check admin.js
grep -q 'charactersTotal' "$U/admin.js"
grep -q 'hm_live_read.characters' "$A/hm-analytics-store.cjs"
[[ $(ps wip_hm -c "select to_regnamespace('hm_analytics') is null") == t ]]
[[ $(ps hm_qa_test -c 'select count(*) from hm_analytics.events') == 0 ]] || { echo 'Обнаружены события. Требуется сверка их происхождения.'; exit 1; }
ps wip_auth -c "select account_id,created_at from identity_v1.sessions where game='hm' limit 0"
B=$(mktemp -d /root/hm004.XXXXXXXX)
echo "Резервная копия и откат: bash $B/rollback.sh"
mkdir "$B/accounts"
for f in hm-*.cjs; do cp -a "$A/$f" "$B/accounts/"; done
cp -a "$U/admin.js" rollback.sh "$B/"
echo "$D" > "$B/target"
runuser -u postgres -- pg_dump -Fc wip_hm > "$B/game.dump"
pg_restore -l "$B/game.dump" >/dev/null
touch "$B/ready"
trap '[[ $BASH_SUBSHELL == 0 ]] || exit 1; trap - ERR; bash "$B/rollback.sh"; exit 1' ERR
systemctl stop hm-analytics
# The unit created for the isolated QA panel still points at hm_qa_test.
# 004 moves the panel to wip_hm; keep the unit, service code and environment consistent.
install -d -m755 "$H"
cat > "$HC" <<'UNIT'
[Service]
Environment=HM_ANALYTICS_DB=wip_hm
Environment=HM_ANALYTICS_DB_USER=hm_analytics_app
UNIT
chmod 644 "$HC"
runuser -u postgres -- pg_dump -Fc -n hm_analytics hm_qa_test > "$B/panel.dump"
pg_restore -l "$B/panel.dump" >/dev/null
if [[ $(ps wip_hm -c "select has_database_privilege('hm_analytics_app','wip_hm','CONNECT')") == f ]]; then
 ps wip_hm -c 'grant connect on database wip_hm to hm_analytics_app'
 touch "$B/granted"
fi
app 'select 1'
[[ $(ps hm_qa_test -c 'select count(*) from hm_analytics.events') == 0 ]]
cp schema.sql "$B/import.sql"
for t in live_accounts characters notes admin_users admin_audit; do
 echo "COPY hm_analytics.$t FROM STDIN;" >> "$B/import.sql"
 ps hm_qa_test -c "COPY hm_analytics.$t TO STDOUT" >> "$B/import.sql"
 echo '\.' >> "$B/import.sql"
done
cat >> "$B/import.sql" <<'SQL'
SELECT setval(pg_get_serial_sequence('hm_analytics.notes','id'),coalesce(max(id),1),max(id) IS NOT NULL) FROM hm_analytics.notes;
SELECT setval(pg_get_serial_sequence('hm_analytics.admin_audit','id'),coalesce(max(id),1),max(id) IS NOT NULL) FROM hm_analytics.admin_audit;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM hm_analytics.live_accounts a WHERE NOT EXISTS(SELECT 1 FROM hm_analytics.latest h WHERE h.account_id::text=a.account_id)) THEN RAISE EXCEPTION 'Unmatched account'; END IF;
 IF NOT EXISTS(SELECT 1 FROM hm_analytics.admin_users WHERE enabled) THEN RAISE EXCEPTION 'Missing admin'; END IF;
END $$;
SQL
ps wip_hm -1 -f - < "$B/import.sql"
touch "$B/migrated"
ps hm_qa_test -c "UPDATE hm_analytics.admin_sessions SET expires_at=now() WHERE expires_at>now()"
for t in live_accounts characters notes admin_users admin_audit; do
 [[ $(ps hm_qa_test -c "select count(*) from hm_analytics.$t") == $(ps wip_hm -c "select count(*) from hm_analytics.$t") ]]
done
install -m 700 sync.sh /usr/local/sbin/hm004-sync
cat >/etc/systemd/system/hm004-sync.service <<'UNIT'
[Unit]
Description=HM player registry
After=postgresql.service
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/hm004-sync
TimeoutStartSec=45
UNIT
cat >/etc/systemd/system/hm004-sync.timer <<'UNIT'
[Unit]
Description=Refresh HM player registry
[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
AccuracySec=5s
[Install]
WantedBy=timers.target
UNIT
chmod 644 /etc/systemd/system/hm004-sync.{service,timer}
systemctl daemon-reload
[[ $(systemctl show hm-analytics.service -p Environment --value) == *HM_ANALYTICS_DB=wip_hm* ]] || { echo 'Не применена настройка HM_ANALYTICS_DB=wip_hm.'; exit 1; }
systemctl start hm004-sync.service
app 'select count(*) from hm_analytics.latest'
for f in hm-*.cjs; do install -m644 "$f" "$A/$f"; done
install -m644 admin.js "$U/admin.js"
(
 cd "$A"
 runuser -u hm_analytics_app -- "$N" - <<'JS'
const pool=new (require('pg').Pool)({host:'/var/run/postgresql',database:'wip_hm',user:'hm_analytics_app'});
(async()=>{
 const rows=await require('./hm-analytics-store.cjs').listCharacters(pool);
 if(rows.characters.length)await require('./hm-analytics-detail.cjs').getCharacter(pool,rows.characters[0].id);
 await require('./hm-analytics-summary.cjs').summary(pool);
})().catch(()=>{process.exitCode=1}).finally(()=>pool.end());
JS
)
systemctl enable --now hm004-sync.timer
systemctl start hm-analytics
for i in {1..12}; do
 code=$(curl -s --max-time 2 -o /dev/null -w '%{http_code}' -H 'Host: admin.wipgame.ru' http://127.0.0.1:18145/api/analytics/summary || true)
 [[ $code == 403 ]] && break
 sleep 1
done
[[ $code == 403 ]]
trap - ERR
echo "HM-ADMIN-PATCH-004 установлен. Откат: bash $B/rollback.sh"
