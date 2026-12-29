#!/usr/bin/env bash
# Update or restore the 3.4.0 runtime files. Additive database changes survive rollback.
set -Eeuo pipefail
umask 077
[[ $EUID == 0 ]]
P=$(cd "$(dirname "$0")" && pwd)
[[ $(cat "$P/COMMIT") =~ ^[0-9a-f]{40}$ ]]
(cd "$P" && sha256sum --quiet -c MANIFEST)
mode=${1:-check}
R=/opt/hm005
A=$(realpath -e /opt/hm-analytics/current)
[[ -d "$A/admin-analytics" && -d "$A/server/accounts" ]] || { echo "FAIL: analytics root"; exit 1; }
S=wip-hm-network
pause=/run/hm-arena-maintenance
B=
owned=no
dirty=no
stopped=no
exec 9>/run/hm-deploy.lock
flock -n 9
[[ $(systemctl show "$S" -p WorkingDirectory --value) == "$R" ]]

web(){
 curl -qfsS --max-time 15 --noproxy '*' --resolve wipgame.ru:443:127.0.0.1 "https://wipgame.ru/online/$1"
}
health(){
 systemctl is-active --quiet hm-analytics && systemctl is-active --quiet "$S" &&
 [[ $(curl -qsS --max-time 5 -o /dev/null -w '%{http_code}' -H 'Host: admin.wipgame.ru' http://127.0.0.1:18145/api/analytics/online) == 403 ]] &&
 [[ $(curl -qsS --max-time 5 -o /dev/null -w '%{http_code}' -H 'Host: wipgame.ru' http://127.0.0.1:18144/qa/hm/hero) == 401 ]]
}
ready(){
 for i in {1..15}; do if health; then return 0; fi; sleep 1; done; return 1
}
db(){ (cd / && runuser -u postgres -- psql -XAtq -v ON_ERROR_STOP=1 -d wip_hm "$@"); }
schema_ok(){
 [[ $(db -c "SELECT has_function_privilege('hm_arena','hm_arena.claim(uuid,text)','execute') AND has_table_privilege('hm_analytics_app','hm_arena.steps','select') AND has_table_privilege('hm_arena','hm_arena.health','insert') AND has_sequence_privilege('hm_arena','hm_arena.battle_no','usage')") == t ]]
}
new_schema(){
 [[ $(db -c "SELECT has_table_privilege('hm_arena','hm_arena.ratings','UPDATE') AND has_table_privilege('hm_arena','hm_arena.rating_log','INSERT') AND has_table_privilege('hm_arena','hm_arena.world_people','INSERT') AND has_table_privilege('hm_arena','hm_arena.signals','UPDATE') AND has_table_privilege('hm_arena','hm_arena.steps','SELECT') AND to_regclass('hm_arena.arena_watch_token') IS NOT NULL AND has_function_privilege('hm_arena','hm_arena.claim(uuid,text)','execute')") == t ]]
}
drain(){
 [[ ! -e $pause && ! -L $pause ]]
 (set -o noclobber; : > "$pause")
 owned=yes
}
quiet(){
 local count
 count=$(runuser -u postgres -- psql -XAtq -v ON_ERROR_STOP=1 wip_hm -c "SELECT (SELECT count(*) FROM hm_arena.rooms WHERE record->'state'->>'result' IS NULL)+(SELECT count(*) FROM hm_arena.lobby l,jsonb_array_elements(l.waiting->'queue') q WHERE (q#>>'{1,expires}')::bigint>extract(epoch from now())*1000)+(SELECT count(*) FROM hm_arena.lobby l, jsonb_array_elements(l.waiting->'invites') i WHERE i#>>'{1,target}' IS NOT NULL AND (i#>>'{1,expires}')::bigint>extract(epoch from now())*1000)")
 [[ $count == 0 ]] || { echo "Active matches, queues or private invitations. Aborting." >&2; return 1; }
}
if [[ $mode == rollback ]]; then
 B=${2:?Provide the backup path}
 [[ $B =~ ^/root/hm340-backup\.[A-Za-z0-9]+$ && ! -L $B && -f $B/READY ]]
 W=$(cat "$B/ROOT")
else
 W=${2:-}
 if [[ -z $W ]]; then
  t=$(mktemp)
  trap 'rm -f "$t"' EXIT
  web arena.html > "$t"
  mapfile -t found < <(find /opt /srv /var/www -type f -name arena.html 2>/dev/null |
   while IFS= read -r f; do
    if [[ -f ${f%/*}/campaign.js ]] && cmp -s "$t" "$f"; then realpath "${f%/*}"; fi
   done | sort -u)
  [[ ${#found[@]} == 1 ]] || { echo "Не удалось однозначно найти папку /online/. Укажите её явно." >&2; exit 1; }
  W=${found[0]}
  rm -f "$t"
  trap - EXIT
 fi
fi
W=$(realpath -e "$W")
[[ $W =~ ^/(opt|srv|var/www)/[A-Za-z0-9._/-]+$ ]]
paths=(online/{index.html,arena.html,battle.html,game.js,campaign.js,battle.js,css/ui-theme.css,hm-network-lobby-ui.js,hm-network-lobby.js,presence.js}
 core/tools/hm-authoritative-{matchmaking,pg-rows,social}.cjs core/server/accounts/hm-live.cjs
 admin-analytics/admin.js server/accounts/hm-analytics-http.cjs)
added=(online/css/map-controls.css online/hall/{cup.svg,gallery.webp,shields.webp}
 core/tools/hm-authoritative-{chronicle,world}.cjs core/server/accounts/{hm-elo,rating}.cjs)
all=("${paths[@]}" "${added[@]}")
dest(){
 case $1 in
  online/*) printf '%s/%s' "$W" "${1#online/}";;
  admin-analytics/*|server/accounts/*) printf '%s/%s\n' "$A" "$1";;
  core/*) printf '%s/%s' "$R" "${1#core/}";;
  *) return 1;;
 esac
}
put(){
 local src=$1 target=$2 t
 t=$(mktemp "${target%/*}/.hm340.XXXXXXXX") || return 1
 if ! cp -p "$target" "$t" || ! cat "$src" > "$t" || ! mv -fT "$t" "$target"; then
  rm -f "$t"; return 1
 fi
}
matches(){
 local from=$1 f target
 for f in "${paths[@]}"; do
  target=$(dest "$f")
  [[ -f $target && $(realpath -e "$target") == "$target" ]] || { echo "Bad target: $f" >&2; return 1; }
  cmp -s "$from/$f" "$target" || { echo "File mismatch: $f" >&2; return 1; }
 done
 for f in "${added[@]}"; do
  target=$(dest "$f")
  [[ $(realpath -m "$target") == "$target" ]] || return 1
  if [[ $from == "$P/next" ]]; then
   [[ -f $target ]] && cmp -s "$from/$f" "$target" || return 1
  else
   [[ ! -e $target && ! -L $target ]] || { echo "Unexpected existing file: $f" >&2; return 1; }
  fi
 done
}
served(){
 local from=$1 f
 for f in "${all[@]}"; do
  if [[ $f == online/* && -f $from/$f ]]; then web "${f#online/}" | cmp -s "$from/$f" - || { echo "HTTPS file mismatch: $f" >&2; return 1; }; fi
 done
}
backup_ok(){ [[ $(cat "$B/ROOT") == "$W" && -f $B/READY ]] && (cd "$B" && sha256sum --quiet -c SUMS); }
replace_from(){
 local f target template tmp
 if [[ $1 == "$P/next" ]]; then
  [[ ! -L $W/hall ]] || return 1
  if [[ ! -d $W/hall ]]; then mkdir -m 755 "$W/hall" || return 1; fi
  for f in "${added[@]}"; do
   target=$(dest "$f") || return 1
   case $f in
    online/*) template=$W/game.js;;
    core/tools/*) template=$R/tools/hm-authoritative-social.cjs;;
    *) template=$R/server/accounts/hm-live.cjs;;
   esac
   tmp=$(mktemp "${target%/*}/.hm340.XXXXXXXX") || return 1
   if ! cp -p "$template" "$tmp" || ! cat "$1/$f" > "$tmp" || ! ln "$tmp" "$target"; then
     rm -f "$tmp"; return 1
   fi
   rm -f "$tmp" || return 1
  done
 else
  for f in "${added[@]}"; do
   target=$(dest "$f") || return 1
   if [[ -e $target || -L $target ]]; then
    [[ $(realpath -e "$target") == "$target" ]] && cmp -s "$P/next/$f" "$target" && rm -- "$target" || return 1
   fi
  done
  if [[ $(cat "$B/HALL") == new && -d $W/hall ]]; then rmdir "$W/hall" || return 1; fi
 fi
 for f in "${paths[@]}"; do target=$(dest "$f"); put "$1/$f" "$target" || return 1; done
 matches "$1"
}
recover(){
 local code=$?
 trap - EXIT INT TERM
 if [[ $dirty == yes ]]; then
  if [[ $stopped == no ]]; then systemctl stop "$S" hm-analytics || exit 1; fi
  if ! quiet || ! backup_ok || ! replace_from "$B"; then
   systemctl start "$S" hm-analytics || true
   echo "Автооткат остановлен. Резервная копия: $B." >&2
   exit 1
  fi
  systemctl start "$S" hm-analytics && ready && served "$B" || exit 1

  echo "Auto-restored $version: $B"
 elif [[ $stopped == yes ]]; then
  systemctl start "$S" hm-analytics && ready || exit 1
 fi
 [[ $owned == no ]] || rm -f "$pause"
 exit "$code"
}
diagnose(){
 local label=$1
 shift
 if "$@"; then echo "OK: $label"; else echo "FAIL: $label" >&2; return 1; fi
}
preflight(){
 [[ ! -e $pause ]] || { echo "FAIL: maintenance active"; return 1; }
 diagnose "PostgreSQL wip_hm permissions" schema_ok
 diagnose "hm-analytics" systemctl is-active --quiet hm-analytics
 diagnose "$S" systemctl is-active --quiet "$S"
 diagnose "local API ports 18144 and 18145" health
 if cmp -s "$P/3.1.7/online/game.js" "$W/game.js"; then version=3.1.7
 elif cmp -s "$P/3.1.9/online/game.js" "$W/game.js"; then version=3.1.9
 elif cmp -s "$P/3.2.0/online/game.js" "$W/game.js"; then version=3.2.0
 else echo "FAIL: unknown game.js (expected 3.1.7, 3.1.9 or 3.2.0)" >&2; return 1; fi
 diagnose "installed files $version" matches "$P/$version"
 diagnose "HTTPS wipgame.ru" served "$P/$version"
 diagnose "arena idle" quiet
}
case $mode in
 plan)
  [[ ! -e /run/hm-arena-plan && ! -L /run/hm-arena-plan ]]
  (set -o noclobber; echo "$(( $(date +%s) + 300 ))" > /run/hm-arena-plan)
  chmod 644 /run/hm-arena-plan
  echo "Arena warning active. New matches stop in 180 seconds. Run cancel-plan to reopen."
  ;;
 cancel-plan)
  rm -f /run/hm-arena-plan
  ;;
 check)
  preflight
  echo "Preflight OK: $version"
  ;;
 verify)
  schema_ok; new_schema; health; matches "$P/next"; served "$P/next"
  [[ $(db -c "SELECT count(*) FROM hm_arena.health WHERE seen>now()-interval '45 seconds'") == 1 ]]
  echo "Version 3.4.0 OK"
  ;;
 install)
  preflight
  [[ ! -f $P/BACKUP && -s $P/../wip_hm.dump ]]
  (cd "$P/.." && sha256sum --quiet -c checksums)
  trap recover EXIT
  trap 'exit 1' INT TERM
  drain
  stopped=yes
  systemctl stop "$S" hm-analytics
  quiet
  matches "$P/$version"
  B=$(mktemp -d /root/hm340-backup.XXXXXXXX)
  printf '%s\n' "$W" > "$B/ROOT"
  echo "$version" > "$B/VERSION"
  if [[ -d $W/hall ]]; then echo existing; else echo new; fi > "$B/HALL"
  for f in "${paths[@]}"; do mkdir -p "$B/${f%/*}"; cp -p "$(dest "$f")" "$B/$f"; done
  (cd "$B" && sha256sum ROOT VERSION HALL "${paths[@]}" > SUMS)
  touch "$B/READY"; backup_ok
  echo "Backup: $B"
  printf "%s\n" "$B" > "$P/BACKUP"
  started=$(db -c "SELECT coalesce(max(extract(epoch FROM seen)),0) FROM hm_arena.health")
  [[ $started =~ ^[0-9]+([.][0-9]+)?$ ]]
  db --single-transaction -f - < "$P/migration.sql"
  new_schema
  dirty=yes
  replace_from "$P/next"
  stopped=no
  systemctl start "$S" hm-analytics
  ready
  served "$P/next"
  for i in {1..25}; do
   if [[ $(db -c "SELECT count(*) FROM hm_arena.health WHERE extract(epoch FROM seen)>$started AND seen>now()-interval '45 seconds'") == 1 ]]; then break; fi
   sleep 1
  done
  [[ $(db -c "SELECT count(*) FROM hm_arena.health WHERE extract(epoch FROM seen)>$started AND seen>now()-interval '45 seconds'") == 1 ]]
  rm -f "$pause"
  trap - EXIT INT TERM
  echo "Version 3.4.0 OK"
  ;;
 rollback)
  backup_ok
  version=$(cat "$B/VERSION")
  [[ $version == 3.1.7 || $version == 3.1.9 || $version == 3.2.0 ]]
  for f in "${paths[@]}"; do cmp -s "$B/$f" "$P/$version/$f"; done
  backup_ok; matches "$P/next"; quiet
  trap recover EXIT
  trap 'exit 1' INT TERM
  drain
  stopped=yes
  systemctl stop "$S" hm-analytics; quiet; matches "$P/next"
  dirty=yes
  replace_from "$B"
  stopped=no
  systemctl start "$S" hm-analytics; ready; served "$B"
  trap - EXIT INT TERM
  rm -f "$pause"
  echo "Version $version restored"
  ;;
 *) echo "Usage: bash update.sh check|install|verify [web-root]; rollback <backup-path>" >&2; exit 2;;
esac
