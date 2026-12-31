#!/bin/bash
set -Eeuo pipefail
umask 077
cd "$(dirname "$0")"
[[ $EUID == 0 ]]
LOCK=/run/hm-deploy.lock
mkdir "$LOCK" 2>/dev/null || { echo 'Другой установщик или обновление HM уже запущен.'; exit 1; }
trap 'rmdir "$LOCK" 2>/dev/null || true' EXIT
trap 'echo "Установка остановлена на строке $LINENO. Сервисы ещё не переключены."' ERR
ps(){ runuser -u postgres -- psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
N=/opt/wip-runtime/node24/bin/node
A=$(readlink -f /opt/hm-analytics/current)
C=/etc/systemd/system/wip-hm-network.service.d
[[ -x /usr/bin/setfacl ]] || { echo 'Нужен пакет Ubuntu acl.'; exit 1; }
[[ -S /run/wip-id-hm.sock && ! -e /opt/hm005 && ! -e "$C/005.conf" ]]
if id hm_arena &>/dev/null;then echo 'Пользователь hm_arena уже существует. Повторная установка остановлена.'; exit 1;fi
[[ $(ps wip_hm -c "select to_regclass('hm_analytics.latest') is not null and to_regnamespace('hm_arena') is null and not exists(select 1 from pg_roles where rolname='hm_arena')") == t ]] || { echo 'Требуется установленный 004 и свободная схема hm_arena.'; exit 1; }
grep -q 'hm_analytics.latest' "$A/server/accounts/hm-analytics-store.cjs"
grep -q playersTab "$A/admin-analytics/admin.js"
for unit in hm-analytics wip-hm-network wip-api-hm;do systemctl is-active --quiet "$unit";done
W=${1:-}
if [[ -z $W ]];then
 mapfile -t dirs < <(find /opt /srv /var/www -type f -name campaign.js 2>/dev/null | while read -r f;do d=$(dirname "$f");if [[ $(realpath "$d") != "$(realpath online)" && -f "$d/battle.js" && -f "$d/arena.html" && -f "$d/game.js" ]] && grep -q HMCampaignStorage "$f";then echo "$d";fi;done)
 if [[ ${#dirs[@]} != 1 ]];then printf 'Укажите каталог сайта /online/ первым аргументом. Найдены %s\n' "${dirs[@]}";exit 1;fi
 W=${dirs[0]}
fi
W=$(realpath "$W")
[[ $W =~ ^/(opt|srv|var/www)/[A-Za-z0-9._/-]+$ && -f $W/battle.js && -f $W/arena.html ]]
grep -q HMCampaignStorage "$W/campaign.js"
web(){ curl --resolve wipgame.ru:443:127.0.0.1 -sS --max-time 10 "https://wipgame.ru$1"; }
web /online/campaign.js | cmp - "$W/campaign.js"
[[ $(curl --resolve wipgame.ru:443:127.0.0.1 -sS -o /dev/null -w '%{http_code}' --max-time 10 https://wipgame.ru/api/v1/save) == 401 ]]
for f in *.cjs admin.js online/{campaign,game,battle,hm-account-client,hm-online-account}.js core/server/accounts/hm-live.cjs;do "$N" --check "$f";done
grep -q 'id="consent"' online/arena.html
grep -q 'id="return-game"' online/arena.html
grep -q '/online/hm-account-client.js' online/arena.html
grep -q '/online/hm-account-client.js' online/index.html
grep -q '/online/hm-online-account.js' online/index.html
grep -q 'hm-arena-auth-pending-v1' online/hm-network-lobby-ui.js
grep -q 'hm007-invite' online/hm-network-lobby-ui.js
grep -q 'hm007-invite' online/campaign.js
grep -q 'hm-network-lobby-ui.js?hm307fix1' online/arena.html
grep -q 'campaign.js?hm307fix1' online/index.html
B=$(mktemp -d /root/hm005.XXXXXXXX)
echo "Резервная копия. Откат командой bash $B/rollback.sh"
echo "$W" > "$B/webpath"
echo "$A" > "$B/adminpath"
cp -a rollback.sh "$A/admin-analytics/admin.js" "$A/server/accounts/hm-analytics-http.cjs" "$A/server/accounts/hm-analytics-summary.cjs" "$B/"
tar -C "$W" -czf "$B/online.tar.gz" .
runuser -u postgres -- pg_dump -Fc wip_hm > "$B/game.dump"
pg_restore -l "$B/game.dump" >/dev/null
OLD="$B/previous-online"
echo "$OLD" > "$B/previous"
STAGE=$(mktemp -d "$W.next.XXXXXXXX")
if [[ -n $(find "$W" -type l -print -quit) ]];then echo 'Нужна проверка ссылок внутри /online/.'; exit 1;fi
cp -a "$W/." "$STAGE/"
[[ -z $(find "$STAGE" -type l -print -quit) ]] || { echo 'Внутри каталога есть ссылки. Нужна проверка путей.'; exit 1; }
cp -r online/. "$STAGE/"
chmod 755 "$STAGE" "$STAGE/css"
find online -type f -printf '%P\n' | while read -r f;do chmod 644 "$STAGE/$f";done
if [[ $(ps hm_qa_test -c "SELECT to_regclass('hm_hero_v1.characters') IS NOT NULL") == t ]];then
 ps hm_qa_test -c "select count(*) AS campaigns FROM hm_hero_v1.characters WHERE campaign IS NOT NULL" | awk '{print "Старые сетевые кампании, оставленные в QA: "$1}'
 runuser -u postgres -- pg_dump -Fc -n hm_hero_v1 hm_qa_test > "$B/previous-heroes.dump"
fi
touch "$B/ready" 
trap '[[ $BASH_SUBSHELL == 0 ]] || exit 1; trap - ERR; echo "Ошибка на строке $LINENO"; bash "$B/rollback.sh"; exit 1' ERR
useradd --system --user-group --no-create-home --shell /usr/sbin/nologin hm_arena
{ echo 'CREATE ROLE hm_arena LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE; GRANT CONNECT ON DATABASE wip_hm TO hm_arena;';cat schema.sql arena-items.sql arena-social.sql; } | ps wip_hm -1 -f -
touch "$B/migrated"
runuser -u hm_arena -- psql -X -v ON_ERROR_STOP=1 wip_hm -c 'SELECT revision FROM hm_arena.cards LIMIT 0'
cp -r core /opt/hm005
touch "$B/installed"
chown -R root:hm_arena /opt/hm005
chmod -R u=rwX,g=rX,o= /opt/hm005
(cd /opt/hm005 && runuser -u hm_arena -- env NODE_PATH=/opt/wip-accounts-1/node_modules "$N" -e "require('./server/accounts/hm-live.cjs')")
systemctl stop wip-hm-network hm-analytics
install -d -m755 "$C"
install -m644 service.conf "$C/005.conf"
install -m644 hm-analytics-*.cjs hm-authoritative-faces.cjs hm-spark-vault.cjs spark-model.json hm-heart.cjs heart-model.json "$A/server/accounts/"
install -m644 admin.js "$A/admin-analytics/admin.js"
systemctl daemon-reload
systemctl start wip-hm-network hm-analytics
for i in {1..12};do
 code=$(curl -s --max-time 2 -o /dev/null -w '%{http_code}' -H 'Host: wipgame.ru' http://127.0.0.1:18144/qa/hm/hero || true)
 [[ $code == 401 ]] && break
 sleep 1
done
[[ $code == 401 ]]
[[ $(curl --resolve wipgame.ru:443:127.0.0.1 -sS --max-time 10 -o /dev/null -w '%{http_code}' https://wipgame.ru/qa/hm/campaign) == 410 ]]
[[ $(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' -H 'Host: admin.wipgame.ru' http://127.0.0.1:18145/api/analytics/online) == 403 ]]
mv "$W" "$OLD"
if ! mv "$STAGE" "$W";then mv "$OLD" "$W";false;fi
touch "$B/swapped"
web /online/presence.js | cmp - online/presence.js
web /online/hm-account-client.js | cmp - online/hm-account-client.js
web /online/hm-online-account.js | cmp - online/hm-online-account.js
web /online/hm-network-lobby-ui.js | cmp - online/hm-network-lobby-ui.js
trap - ERR
echo "HM 005 установлен. https://wipgame.ru/online/  Откат: bash $B/rollback.sh"
