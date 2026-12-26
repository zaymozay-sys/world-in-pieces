#!/usr/bin/env bash
# Update existing HM 005 only; adds only the arena debit function.
set -Eeuo pipefail
umask 077
[[ $EUID == 0 ]]
mode=${1:?check/install/verify/rollback}
P=$(cd "$(dirname "$0")" && pwd)
[[ ${2:-} =~ ^[a-f0-9]{40}$ && $(cat "$P/COMMIT") == "$2" ]]
(cd "$P" && sha256sum --quiet -c MANIFEST)
exec 9>/run/hm-deploy.lock
flock -n 9
W=${3:-}
if [[ -z $W && -f /root/hm311-backup/root ]]; then W=$(cat /root/hm311-backup/root); fi
if [[ -z $W ]]; then
 t=$(mktemp)
 trap 'rm -f "$t"' EXIT
 curl -qfsS --max-time 20 --noproxy '*' --resolve wipgame.ru:443:127.0.0.1 https://wipgame.ru/online/arena.html > "$t"
 mapfile -t roots < <(find /opt /srv /var/www -type f -name arena.html | while read -r f; do
  if [[ -f ${f%/*}/campaign.js ]] && cmp -s "$t" "$f"; then dirname "$f"; fi
 done)
 [[ ${#roots[@]} == 1 ]] || { echo "Ambiguous web root"; exit 1; }
 W=${roots[0]}
 rm -f "$t"
 trap - EXIT
fi
W=$(realpath -e "$W")
[[ $W =~ ^/(opt|srv|var/www)/[A-Za-z0-9._/-]+$ && -f $W/campaign.js ]]
R=/opt/hm005; B=/root/hm311-backup; S=wip-hm-network
N=/opt/wip-runtime/node24/bin/node
[[ -x $N && -d $P/online && -d $P/core ]]
[[ $(systemctl show "$S" -p WorkingDirectory --value) == "$R" ]]
added=(js/bestiary.js js/medals.js js/village.js)
server=(server/accounts/hm-live.cjs tools/hm-authoritative-{battle,card,effects,matchmaking,pg-rows,server}.cjs tools/hm-tactical-{offline,server}.cjs tools/vendor/hm-core/{protocol,battle-items}.cjs)
sig='hm_arena.consume_item(uuid,text,bigint,text,bigint)'
ps(){ runuser -u postgres -- psql -XAtq -v ON_ERROR_STOP=1 wip_hm "$@"; }

files=(index.html arena.html battle.html game.js battle.js campaign.js)
web(){ curl -qfsS --max-time 20 --noproxy '*' --resolve wipgame.ru:443:127.0.0.1 "https://wipgame.ru/online/$1"; }
health(){ systemctl is-active --quiet "$S" && [[ $(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' -H 'Host: wipgame.ru' http://127.0.0.1:18144/qa/hm/hero) == 401 ]]; }
wait_health(){ local i; for i in {1..15}; do if health; then return 0; fi; sleep 1; done; return 1; }
quiet(){ [[ $(runuser -u postgres -- psql -XAtq -v ON_ERROR_STOP=1 wip_hm -c "SELECT count(*) FROM hm_arena.rooms WHERE record->'state'->>'result' IS NULL") == 0 ]]; }
check(){
 for dep in systemctl runuser curl sha256sum mktemp cmp; do command -v "$dep" >/dev/null; done
 NODE_PATH=/opt/wip-accounts-1/node_modules "$N" -e "require.resolve('pg')"
 for f in game.js battle.js campaign.js; do "$N" --check "$P/online/$f"; done
 [[ $(ps -c "SELECT to_regprocedure('cloud_v1.save(uuid,bigint,jsonb)') IS NOT NULL AND to_regprocedure('$sig') IS NULL") == t ]]
 for f in "${added[@]}"; do
  [[ ! -e $R/$f && ! -L $R/$f ]]
  "$N" --check "$P/core/$f"
 done
 (
  stage=$(mktemp -d)
  trap 'rm -rf "$stage"' EXIT
  cp -r "$R/js" "$R/tools" "$R/server" "$stage/"
  cp -r "$P/core/." "$stage/"
  NODE_PATH=/opt/wip-accounts-1/node_modules "$N" -e "require(process.argv[1])" "$stage/server/accounts/hm-live.cjs"
 )
 health; web index.html | cmp - "$W/index.html"; grep -q "GAME_VERSION = '3.1.0'" "$W/game.js"; grep -q "GAME_VERSION = '3.1.1'" "$P/online/game.js"; [[ ! -e $B ]]; for f in "${files[@]}"; do [[ -f $W/$f && ! -L $W/$f ]]; done; for f in "${server[@]}"; do [[ -f $R/$f && ! -L $R/$f ]]; "$N" --check "$P/core/$f"; done; [[ -z $(find "$W" "$R/tools" "$R/js" "$R/server" -type l -print -quit) ]]; quiet; }
verify(){
 [[ $(ps -c "SELECT has_function_privilege('hm_arena','$sig','EXECUTE')") == t ]]
 for f in "${added[@]}"; do cmp "$P/core/$f" "$R/$f"; done
 health; for f in "${files[@]}"; do cmp "$P/online/$f" "$W/$f"; web "$f" | cmp - "$W/$f"; done; for f in "${server[@]}"; do cmp "$P/core/$f" "$R/$f"; done; }
put(){ local src=$1 dst=$2 tmp; tmp=$(mktemp "${dst%/*}/.hm311.XXXXXXXX"); cp -p "$dst" "$tmp"; cat "$src" > "$tmp"; touch -r "$src" "$tmp"; mv -fT "$tmp" "$dst"; }
backup_ok(){
 [[ -f $B/ready && $(cat "$B/root") == "$W" ]]
 (cd "$B" && sha256sum --quiet -c sums)
}
recover(){
 local rc=$?
 trap - EXIT INT TERM
 if [[ $dirty == yes ]]; then
  backup_ok
  systemctl stop "$S"
  if ! quiet; then systemctl start "$S"; echo "Active battle or DB unavailable; rollback suspended"; exit 1; fi
  restore
 elif [[ $stopped == yes ]]; then
  systemctl start "$S"
  wait_health
 fi
 exit "$rc"
}
restore(){
 for f in "${server[@]}"; do put "$B/core/$f" "$R/$f"; cmp "$B/core/$f" "$R/$f"; done
 for f in "${files[@]}"; do put "$B/online/$f" "$W/$f"; cmp "$B/online/$f" "$W/$f"; done
 for f in "${added[@]}"; do rm -f "$R/$f"; done
 ps -c "DROP FUNCTION IF EXISTS $sig"
 systemctl start "$S"
 wait_health
 for f in "${files[@]}"; do web "$f" | cmp - "$B/online/$f"; done
 mv "$B/ready" "$B/restored"
}
stopped=no
dirty=no
case $mode in
 check) check;;
 verify) verify;;
 rollback)
  backup_ok
  quiet
  trap recover EXIT
  trap 'exit 1' INT TERM
  stopped=yes
  systemctl stop "$S"
  quiet
  restore
  trap - EXIT INT TERM;;
 install)
  check
  trap recover EXIT
  trap 'exit 1' INT TERM
  stopped=yes
  systemctl stop "$S"
  quiet
  mkdir -m700 "$B"
  echo "$W" > "$B/root"
  for f in "${files[@]}"; do
   mkdir -p "$(dirname "$B/online/$f")"
   cp -p "$W/$f" "$B/online/$f"
   cmp "$W/$f" "$B/online/$f"
  done
  for f in "${server[@]}"; do
   mkdir -p "$B/core/${f%/*}"
   cp -p "$R/$f" "$B/core/$f"
   cmp "$R/$f" "$B/core/$f"
  done
  (cd "$B" && sha256sum root "${files[@]/#/online/}" "${server[@]/#/core/}" > sums)
  touch "$B/ready"
  backup_ok
  dirty=yes
  ps -1 -f - < "$P/arena-items.sql"
  for f in "${added[@]}"; do
   cp -p "$R/js/hero.js" "$R/$f"
   put "$P/core/$f" "$R/$f"
  done
  for f in "${server[@]}"; do put "$P/core/$f" "$R/$f"; done
  for f in "${files[@]}"; do put "$P/online/$f" "$W/$f"; web "$f" | cmp - "$P/online/$f"; done
  systemctl start "$S"
  wait_health
  verify
  trap - EXIT INT TERM
  echo "Backup: $B";;
 *) exit 2;;
esac
