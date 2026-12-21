#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
B=$PWD
[[ $EUID == 0 && $B == /root/hm005.* && -f ready ]]
W=$(cat webpath)
A=$(cat adminpath)
[[ $(readlink -f /opt/hm-analytics/current) == "$A" ]]
systemctl stop wip-hm-network hm-analytics
rm -f /etc/systemd/system/wip-hm-network.service.d/005.conf
systemctl daemon-reload
if [[ -f swapped ]]; then
 mv "$W" "$B/disabled-online"
 mv "$(cat previous)" "$W"
fi
cp -a admin.js "$A/admin-analytics/"
cp -a hm-analytics-*.cjs "$A/server/accounts/"
if [[ -f migrated ]]; then
 runuser -u postgres -- pg_dump -Fc -n hm_arena wip_hm > "$B/arena.dump"
 runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 wip_hm -c "ALTER SCHEMA hm_arena RENAME TO hm005_archive_$(date +%s); ALTER ROLE hm_arena NOLOGIN"
fi
if [[ -f installed ]]; then mv /opt/hm005 "$B/core"; fi
if id hm_arena >/dev/null 2>&1;then setfacl -x u:hm_arena /run/wip-id-hm.sock 2>/dev/null || true;fi
systemctl start hm-analytics wip-hm-network
mv ready restored
echo "Возвращены прежние сервисы. Игровые сохранения не откатывались."
