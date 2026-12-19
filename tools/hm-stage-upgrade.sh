#!/bin/bash
set -euo pipefail
[[ $1 =~ ^[0-9a-f]{40}$ ]]
cd /opt/wip-hm-network
test -d current
test ! -e previous-$1
existing=0
if test -e "/etc/systemd/system/wip-hm-network.service.d/online.conf"; then
 grep -qx 'Environment=HM_SERVER_HEROES=1' "/etc/systemd/system/wip-hm-network.service.d/online.conf"
 existing=1
fi
base="https://raw.githubusercontent.com/zaymozay-sys/world-in-pieces/$1"
export base
mkdir "stage-$1"
cd "stage-$1"
mkdir -p tools/vendor/hm-core server/accounts js tests
printf '%s\n' tools/hm-authoritative-core.cjs tools/hm-authoritative-card.cjs tools/hm-authoritative-effects.cjs tools/hm-authoritative-battle.cjs tools/hm-tactical-server.cjs tools/hm-tactical-offline.cjs tools/hm-tactical-rules.cjs tools/hm-authoritative-matchmaking.cjs tools/hm-authoritative-server.cjs js/authoritative-live-qa.js server/accounts/hm-network-http.cjs tools/vendor/hm-core/protocol.cjs tools/vendor/hm-core/engine.cjs tools/vendor/hm-core/rng.cjs tools/vendor/hm-core/combat.cjs tools/vendor/hm-core/ai.cjs tools/vendor/hm-core/battle-items.cjs js/bestiary.js js/i18n.js js/quests.js server/accounts/hm-pve.cjs js/tiers.js js/balance.js js/hero.js js/items.js js/factions.js js/stones.js js/runes.js js/elixirs.js js/combat.js js/ammo.js server/accounts/hm-hero-actions.cjs server/accounts/hm-hero-model.cjs server/accounts/hm-hero-store.cjs server/accounts/hm-hero-store.sql server/accounts/hm-hero-http.cjs tools/vendor/hm-core/elixirs.cjs js/hm-network-lobby.js tools/hm-network-smoke.cjs tools/hm-authoritative-pg-rows.cjs tools/hm-authoritative-pg-rows.sql server/accounts/hm-network-start.cjs server/accounts/hm-network-service.cjs server/accounts/hm-network-identity.cjs server/accounts/wip-hm-network.service tests/hm-server-heroes.test.cjs | xargs -n1 -P4 sh -ec 'curl -fsSL --max-time 35 --retry 2 "$base/$1" -o "$1"' sh
ashero(){ runuser -u hm_qa_test -- env NODE_PATH=/opt/wip-accounts-1/node_modules "$@"; }
node=/opt/wip-runtime/node24/bin/node
ashero "$node" --test tests/hm-server-heroes.test.cjs
(umask 077; ashero pg_dump -Fc hm_qa_test > "/root/hm-before-$1.dump")
pg_restore -l "/root/hm-before-$1.dump" >/dev/null
ashero psql -X -v ON_ERROR_STOP=1 -f server/accounts/hm-hero-store.sql
ashero "$node" tools/hm-network-smoke.cjs --postgres --heroes
ashero curl --unix-socket /run/wip-id-hm.sock -fsS -d '{}' http://localhost/ready
cd ..
dir=/etc/systemd/system/wip-hm-network.service.d
mkdir -p "$dir"
rollback(){
 trap - ERR
 if (( !existing )) && test -e "$dir/online.conf"; then mv "$dir/online.conf" "disabled-$1.conf"; fi
 if test -d "previous-$1"; then
  if test -d current; then mv current "failed-$1"; fi
  mv "previous-$1" current
 fi
 systemctl daemon-reload
 systemctl restart wip-hm-network
}
trap rollback ERR
systemctl stop wip-hm-network
mv current "previous-$1"
mv "stage-$1" current
if (( !existing )); then printf '[Service]\nEnvironment=HM_SERVER_HEROES=1\n' > "$dir/online.conf"; fi
systemctl daemon-reload
systemctl start wip-hm-network
sleep 2
systemctl is-active wip-hm-network
test "$(curl -sS -H 'Host: wipgame.ru' -o /dev/null -w '%{http_code}' http://127.0.0.1:18144/qa/hm/hero)" = 401
trap - ERR
echo HM_SERVER_HEROES_OK
