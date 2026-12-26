#!/usr/bin/env bash
# Static delta for installed HM 3.0.5. No database or service changes.
set -euo pipefail
[[ $EUID == 0 ]]
umask 077
exec 9>/run/hm-deploy.lock
flock -n 9
B=/root/hm306-backup
if [[ ${1:-} == rollback ]]; then
  tar -C / -xpf "$B/files.tar"
  echo "Restored $B"
  exit
fi
[[ ! -e $B ]] || { echo "Existing $B - preserve it first"; exit 1; }
D=$(cd "$(dirname "$0")" && pwd)
if [[ -d $D/online && -f $D/admin.js ]]; then cd "$D"; else cd "$D/../.."; fi
N=/opt/wip-runtime/node24/bin/node
[[ -x $N ]] || N=$(command -v node)
T=$(mktemp -d /root/hm306.XXXXXX)
trap 'rm -rf "$T"' EXIT
web(){ curl -fsS --max-time 20 --resolve wipgame.ru:443:127.0.0.1 "https://wipgame.ru/online/$1"; }
web campaign.js >"$T/live"
grep -q 'game.js?hm305' "$T/live"
mapfile -t candidates < <(find /var/www /srv /opt -type f -name campaign.js 2>/dev/null | while read -r f; do
 d=$(dirname "$f")
 if [[ -f $d/arena.html && -f $d/game.js ]] && cmp -s "$f" "$T/live"; then echo "$d"; fi
done)
[[ ${#candidates[@]} == 1 ]] || { echo "Cannot identify unique active online directory"; exit 1; }
W=${candidates[0]}
A=$(realpath -e /opt/hm-analytics/current/admin-analytics/admin.js)
grep -q playersTab "$A"
if [[ -f ./admin.js && -d ./online ]]; then ln -s "$PWD" "$T/pkg"; else "$N" ops/hm005/package.cjs . "$T/pkg"; fi
files=(campaign.js game.js battle.js hm-network-lobby-ui.js arena.html battle.html index.html)
paths=("${A#/}")
for f in "${files[@]}"; do
 [[ -f $W/$f && ! -L $W/$f ]]
 web "$f" | cmp - "$W/$f"
 paths+=("${W#/}/$f")
done
mkdir "$B"
tar -C / -cpf "$B/files.tar" "${paths[@]}"
tar -tf "$B/files.tar" >/dev/null
restore(){ trap - ERR INT TERM; tar -C / -xpf "$B/files.tar"; echo "Rolled back"; exit 1; }
trap restore ERR INT TERM
replace(){ install -m 0644 "$1" "$2.hm306.$$"; mv -fT "$2.hm306.$$" "$2"; }
replace "$T/pkg/admin.js" "$A"
for f in "${files[@]}"; do replace "$T/pkg/online/$f" "$W/$f"; done
for f in "" "${files[@]}"; do web "$f" | cmp - "$T/pkg/online/${f:-index.html}"; done
cmp "$A" "$T/pkg/admin.js"
trap - ERR INT TERM
echo "HM 3.0.6 installed at $W. Backup $B"
