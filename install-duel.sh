#!/bin/bash
set -eu
test "$(id -u)" = 0 || { echo "Run as root"; exit 1; }
rev=${1:?commit}
[[ $rev =~ ^[a-f0-9]{40}$ ]]
node=$(command -v node)
"$node" -e 'if(parseInt(process.versions.node)<18)throw Error("Node 18+ required")'
cert=
for dir in /etc/letsencrypt/live/*; do
 if test -r "$dir/privkey.pem" && openssl x509 -in "$dir/fullchain.pem" -noout -checkhost wipgame.ru | grep -q 'does match certificate'; then cert=$dir; break; fi
done
test -n "$cert" || { echo "Missing TLS certificate for wipgame.ru"; exit 1; }
unit=/etc/systemd/system/hm-duel.service
if test -e "$unit"; then
 grep -qx "# hm-duel $rev" "$unit" || { echo "Existing service, stopped installation"; exit 1; }
 systemctl start hm-duel
else
 if ss -lntH | grep -q ':18443 '; then echo "Port 18443 occupied";exit 1;fi
 tmp=$(mktemp -d)
 trap 'rm -rf "$tmp"' EXIT
 git -C "$tmp" init -q
 git -C "$tmp" remote add origin https://github.com/zaymozay-sys/world-in-pieces.git
 git -C "$tmp" config remote.origin.promisor true
 git -C "$tmp" config remote.origin.partialclonefilter blob:none
 git -C "$tmp" fetch -q --depth=1 --filter=blob:none origin "$rev"
 git -C "$tmp" checkout -q "$rev" -- run.cjs js/{art-files,art,tiers,balance,hero,items,factions,stones,runes,elixirs,combat,duel,native,i18n,gems,sound,authoritative-live-qa}.js css/{style,battle-dock}.css tools/duel.html tools/qa-hm-browser.css 'tools/hm-*.cjs' tools/vendor/hm-core 'art/ui/battle3-*.webp' 'art/ui/stat-*.webp' 'art/ui/fx-*.webp' art/ui/{panel,bg-arena,bg-battle}.webp 'art/heroes/*-m-portrait.webp' 'art/gems/*.webp' 'art/spells/*.webp'
 dest=$(mktemp -d /opt/hm-duel.XXXXXXXX)
 cp -r "$tmp"/{run.cjs,art,css,js,tools} "$dest/"
 chmod 755 "$dest"
 cat > "$unit" <<UNIT
# hm-duel $rev
[Unit]
Description=HM private two-player duel
After=network.target
[Service]
DynamicUser=yes
RuntimeDirectory=hm-duel
RuntimeDirectoryMode=0700
LoadCredential=key:$cert/privkey.pem
LoadCredential=chain:$cert/fullchain.pem
WorkingDirectory=$dest
ExecStart=$node $dest/run.cjs
ProtectSystem=strict
NoNewPrivileges=yes
PrivateTmp=yes
MemoryMax=300M
UNIT
 systemctl daemon-reload
 systemctl start hm-duel
fi
for i in {1..12};do
 if test -s /run/hm-duel/links && curl --noproxy '*' --resolve wipgame.ru:18443:127.0.0.1 -fsS https://wipgame.ru:18443/qa/lobby >/dev/null;then
 echo "Player 1 / Player 2"; cat /run/hm-duel/links; exit 0
 fi
 sleep 1
done
systemctl status hm-duel --no-pager
exit 1
