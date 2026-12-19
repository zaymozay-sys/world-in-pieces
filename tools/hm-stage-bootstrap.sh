#!/bin/bash
set -euo pipefail
cd /opt/wip-accounts-1
node=/opt/wip-runtime/node24/bin/node
pg=$("$node" -p 'require.resolve("pg")')
echo "$pg"
root=/opt/wip-hm-network
test ! -e "$root/current/tools"
test ! -e /etc/systemd/system/wip-hm-network.service
test ! -e /etc/wip-hm-network
test -S /run/wip-id-hm.sock
test -z "$(ss -H -lnt 'sport = :18144')"
install -d -m755 "$root/current"
cd "$root/current"
export base="https://raw.githubusercontent.com/zaymozay-sys/world-in-pieces/$1"
mkdir -p tools/vendor/hm-core server/accounts js
printf '%s\n' tools/hm-authoritative-core.cjs tools/hm-authoritative-card.cjs tools/hm-authoritative-effects.cjs tools/hm-authoritative-battle.cjs tools/hm-tactical-server.cjs tools/hm-tactical-offline.cjs tools/hm-tactical-rules.cjs tools/hm-authoritative-matchmaking.cjs tools/hm-authoritative-server.cjs js/authoritative-live-qa.js server/accounts/hm-network-http.cjs tools/vendor/hm-core/protocol.cjs tools/vendor/hm-core/engine.cjs tools/vendor/hm-core/rng.cjs tools/vendor/hm-core/combat.cjs tools/vendor/hm-core/ai.cjs tools/vendor/hm-core/battle-items.cjs js/tiers.js js/balance.js js/hero.js js/items.js js/factions.js js/stones.js js/runes.js js/elixirs.js js/combat.js js/ammo.js server/accounts/hm-hero-actions.cjs server/accounts/hm-hero-model.cjs server/accounts/hm-hero-store.cjs server/accounts/hm-hero-store.sql server/accounts/hm-hero-http.cjs tools/vendor/hm-core/elixirs.cjs js/hm-network-lobby.js tools/hm-network-smoke.cjs tools/hm-authoritative-pg-rows.cjs tools/hm-authoritative-pg-rows.sql server/accounts/hm-network-start.cjs server/accounts/hm-network-service.cjs server/accounts/hm-network-identity.cjs server/accounts/wip-hm-network.service | xargs -n1 -P4 sh -ec 'curl --max-time 30 --retry 2 -fsSL "$base/$1" -o "$1"' sh
useradd --system --user-group --no-create-home --shell /usr/sbin/nologin hm_qa_test
install -d -m750 -g hm_qa_test /etc/wip-hm-network
echo '[]' > /etc/wip-hm-network/reviewed.json
chmod 640 /etc/wip-hm-network/reviewed.json
chgrp hm_qa_test /etc/wip-hm-network/reviewed.json
runuser -u postgres -- createuser --no-superuser --no-createdb --no-createrole hm_qa_test
runuser -u postgres -- createdb -O hm_qa_test hm_qa_test
runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c 'REVOKE ALL ON DATABASE hm_qa_test FROM PUBLIC'
runuser -u hm_qa_test -- psql -Atc 'select current_user'
runuser -u hm_qa_test -- "$node" tools/hm-network-smoke.cjs
install -m644 server/accounts/wip-hm-network.service /etc/systemd/system/
systemctl daemon-reload
runuser -u hm_qa_test -- env NODE_PATH=/opt/wip-accounts-1/node_modules "$node" -p 'require.resolve("pg")'
# Grant connect permission only on the current socket. Recheck after socket replacement.
python3 - <<'PY'
import ctypes as c,pwd,stat,os
p=b'/run/wip-id-hm.sock'
assert stat.S_IMODE(os.stat(p).st_mode)==0o600
lib=c.CDLL("libacl.so.1")
lib.acl_from_text.restype=c.c_void_p
a=lib.acl_from_text(b'u::rw-,u:hm_qa_test:-w-,g::---,m::-w-,o::---')
assert a and lib.acl_set_file(p,32768,c.c_void_p(a))==0
PY
runuser -u hm_qa_test -- curl --unix-socket /run/wip-id-hm.sock -fsS -d '{}' http://localhost/ready
systemctl start wip-hm-network
sleep 2
systemctl is-active wip-hm-network
curl -sS -H 'Host: wipgame.ru' http://127.0.0.1:18144/qa/hm/status
