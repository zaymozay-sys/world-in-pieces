#!/bin/bash
set -Eeuo pipefail
cd "$(dirname "$0")"
B=$PWD
[[ $EUID == 0 && $B == /root/hm004.* && -f ready ]]
D=$(cat target)
[[ $(readlink -f /opt/hm-analytics/current) == "$D" ]]
systemctl disable --now hm004-sync.timer 2>/dev/null || true
systemctl stop hm004-sync.service 2>/dev/null || true
systemctl stop hm-analytics.service
cp -a accounts/. "$D/server/accounts/"
cp -a admin.js "$D/admin-analytics/admin.js"
if [[ -f migrated ]]; then
 runuser -u postgres -- pg_dump -Fc -n hm_analytics wip_hm > "$B/after-$(date +%s).dump"
 runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 -d wip_hm -c "ALTER SCHEMA hm_analytics RENAME TO hm004_archive_$(date +%s)"
 mv migrated archived
fi
if [[ -f granted ]]; then
 runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 -d wip_hm -c 'REVOKE CONNECT ON DATABASE wip_hm FROM hm_analytics_app'
fi
rm -f /etc/systemd/system/hm004-sync.{timer,service} /usr/local/sbin/hm004-sync
rm -f /etc/systemd/system/hm-analytics.service.d/004.conf
rmdir /etc/systemd/system/hm-analytics.service.d 2>/dev/null || true
systemctl daemon-reload
systemctl start hm-analytics.service
mv ready restored
echo "Восстановлена предыдущая версия. Архив в $B"
