#!/usr/bin/env bash
# Static /online/ only. No service restart, SQL, or changes to the root SW.
set -Eeuo pipefail
umask 077
[[ $EUID == 0 ]]
exec 9>/run/hm-deploy.lock
flock -n 9
cd "$(dirname "$0")/../.."
base=8ededaca50e46cee831b3b023da30616baedcfd7
[[ $(git rev-parse HEAD^) == "$base" && -z $(git status --porcelain) ]]
mode=${1:?check/install/verify/rollback}
case $mode in check|install|verify|rollback) ;; *) exit 2;; esac
T=$(mktemp -d /root/hm309.XXXXXXXX)
trap 'rm -rf "$T"' EXIT
B=/root/hm309-backup
N=/opt/wip-runtime/node24/bin/node
[[ -x $N ]] || N=$(command -v node)
mkdir "$T/src"
git archive "$base" js css tools/vendor/hm-core tools/*.cjs server/accounts ops/hm005 index.html network-lobby.html | tar -x -C "$T/src"
"$N" "$T/src/ops/hm005/package.cjs" "$T/src" "$T/old"
"$N" ops/hm005/package.cjs . "$T/new"
old=$T/old/online
new=$T/new/online
files=(hm-network-lobby.js game.js battle.js campaign.js index.html arena.html battle.html)
worker=arena-sw.js
web(){ curl -qfsS --max-time 20 --noproxy '*' --resolve wipgame.ru:443:127.0.0.1 "https://wipgame.ru/online/$1"; }
systemctl is-active --quiet wip-hm-network
R=$(realpath -e "/proc/$(systemctl show wip-hm-network -p MainPID --value)/cwd")
for f in server/accounts/hm-live.cjs tools/hm-authoritative-matchmaking.cjs tools/hm-authoritative-pg-rows.cjs; do
 cmp "$T/old/core/$f" "$R/$f"
done
for f in tools/hm-authoritative-effects.cjs tools/hm-authoritative-battle.cjs tools/vendor/hm-core/protocol.cjs; do
 cmp -s "$T/old/core/$f" "$R/$f" || echo "WARNING: verify server motion descriptors in $f"
done
web arena.html >"$T/live"
mapfile -t roots < <(find /opt /srv /var/www -type f -name arena.html | while read -r f; do
 if [[ -f ${f%/*}/campaign.js ]] && cmp -s "$T/live" "$f"; then dirname "$f"; fi
done)
[[ ${#roots[@]} == 1 ]] || { echo 'Ambiguous /online/ root'; exit 1; }
W=${roots[0]}
verify(){
 local dir=$1 f list=("${files[@]}" hm-network-lobby-ui.js)
 if [[ $dir == "$new" ]]; then list+=("$worker"); else [[ ! -e $W/$worker && ! -L $W/$worker ]]; fi
 for f in "${list[@]}"; do
  [[ -f $W/$f && ! -L $W/$f ]]
  cmp "$dir/$f" "$W/$f"
  web "$f" | cmp - "$W/$f"
 done
 web '' | cmp - "$dir/index.html"
 echo "OK $W $dir"
}
put(){
 local tmp
 tmp=$(mktemp "$W/.hm309.XXXXXXXX")
 if [[ $1 == "$B" ]]; then
  cp -p "$1/$2" "$tmp"
 else
  install -m 644 "$1/$2" "$tmp"
 fi
 mv -fT "$tmp" "$W/$2"
}
restore(){
 local f
 [[ $(cat "$B/root") == "$W" ]]
 for f in "${files[@]}"; do cmp "$B/$f" "$old/$f"; done
 for f in "${files[@]}"; do put "$B" "$f"; done
 rm -f "$W/$worker"
 verify "$old"
}
case $mode in
 check) verify "$old";;
 verify) verify "$new";;
 rollback) verify "$new"; restore;;
 install)
  verify "$old"
  mkdir -m700 "$B"
  echo "$W" >"$B/root"
  for f in "${files[@]}"; do cp -p "$W/$f" "$B/"; cmp "$B/$f" "$old/$f"; done
  trap 'trap - ERR INT TERM; echo "Restoring 3.0.8"; restore; exit 1' ERR INT TERM
  put "$new" "$worker"
  for f in "${files[@]}"; do put "$new" "$f"; done
  verify "$new"
  trap - ERR INT TERM
  echo "Backup $B";;
esac
