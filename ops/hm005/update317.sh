#!/usr/bin/env bash
# Update or restore the 3.1.7 runtime files. Reversible claim function replacement.
set -Eeuo pipefail
umask 077
[[ $EUID == 0 ]]
P=$(cd "$(dirname "$0")" && pwd)
[[ $(cat "$P/COMMIT") =~ ^[0-9a-f]{40}$ ]]
(cd "$P" && sha256sum --quiet -c MANIFEST)
mode=${1:-check}
R=/opt/hm005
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
claim_ok(){
 local body
 body=$(cat "$P/$1.body")
 [[ $(db -c "SELECT prosrc=\$claim\$$body\$claim\$ FROM pg_proc WHERE oid='hm_arena.claim(uuid,text)'::regprocedure AND prosecdef") == t ]]
}
set_claim(){
 db -1 -f - < "$P/$1.sql" && claim_ok "$1"
}
schema_ok(){
 [[ $(db -c "SELECT has_function_privilege('hm_arena','hm_arena.claim(uuid,text)','execute') AND has_table_privilege('hm_analytics_app','hm_arena.steps','select') AND has_table_privilege('hm_arena','hm_arena.health','insert') AND has_sequence_privilege('hm_arena','hm_arena.battle_no','usage')") == t ]]
}
drain(){
 [[ ! -e $pause && ! -L $pause ]]
 (set -o noclobber; : > "$pause")
 owned=yes
}
quiet(){
 local count
 count=$(runuser -u postgres -- psql -XAtq -v ON_ERROR_STOP=1 wip_hm -c "SELECT (SELECT count(*) FROM hm_arena.rooms WHERE record->'state'->>'result' IS NULL)+(SELECT count(*) FROM hm_arena.lobby l, jsonb_array_elements(l.waiting->'invites') i WHERE i#>>'{1,target}' IS NOT NULL AND (i#>>'{1,expires}')::bigint>extract(epoch from now())*1000)")
 [[ $count == 0 ]] || { echo "Unfinished matches or private invitations. Aborting." >&2; return 1; }
}
if [[ $mode == rollback ]]; then
 B=${2:?Provide the backup path}
 [[ $B =~ ^/root/hm317-backup\.[A-Za-z0-9]+$ && ! -L $B && -f $B/READY ]]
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
paths=(online/{index.html,arena.html,battle.html,game.js,campaign.js,battle.js,css/{style,battle-finish,ui-theme}.css,hm-network-lobby-ui.js,app.webmanifest} core/tools/hm-authoritative-{pg-rows,social}.cjs core/server/accounts/hm-live.cjs)
dest(){
 case $1 in
  online/*) printf '%s/%s' "$W" "${1#online/}";;
  core/*) printf '%s/%s' "$R" "${1#core/}";;
  *) return 1;;
 esac
}
put(){
 local src=$1 target=$2 t
 t=$(mktemp "${target%/*}/.hm317.XXXXXXXX") || return 1
 if ! cp -p "$target" "$t" || ! cat "$src" > "$t" || ! mv -fT "$t" "$target"; then
  rm -f "$t"; return 1
 fi
}
matches(){
 local from=$1 f target
 for f in "${paths[@]}"; do
  target=$(dest "$f")
  [[ -f $target && $(realpath -e "$target") == "$target" ]] || { echo "Bad target: $f" >&2; return 1; }
  cmp -s "$from/$f" "$target" || { echo "Не совпадает файл: $f" >&2; return 1; }
 done
}
served(){
 local from=$1 f
 for f in "${paths[@]}"; do
  if [[ $f == online/* ]]; then web "${f#online/}" | cmp -s "$from/$f" - || { echo "Сайт отдаёт другой файл: $f" >&2; return 1; }; fi
 done
}
backup_ok(){ [[ $(cat "$B/ROOT") == "$W" && -f $B/READY ]] && (cd "$B" && sha256sum --quiet -c SUMS); }
replace_from(){
 local f target
 for f in "${paths[@]}"; do target=$(dest "$f"); put "$1/$f" "$target" || return 1; done
 matches "$1"
}
recover(){
 local code=$?
 trap - EXIT INT TERM
 if [[ $dirty == yes ]]; then
  if [[ $stopped == no ]]; then systemctl stop "$S" || exit 1; fi
  if ! quiet || ! backup_ok || ! replace_from "$B" || ! set_claim previous; then
   systemctl start "$S" || true
   echo "Автооткат остановлен. Резервная копия: $B." >&2
   exit 1
  fi
  systemctl start "$S" && ready && served "$B" || exit 1

  echo "Автоматически восстановлена 3.1.6: $B"
 elif [[ $stopped == yes ]]; then
  systemctl start "$S" && ready || exit 1
 fi
 [[ $owned == no ]] || rm -f "$pause"
 exit "$code"
}
preflight(){ [[ ! -e $pause ]] && schema_ok && claim_ok previous && health && matches "$P/previous" && served "$P/previous" && quiet; }
case $mode in
 check)
  preflight
  echo "Preflight OK: 3.1.6, незавершённых боёв нет. Файлы и БД не изменены."
  ;;
 verify)
  schema_ok; claim_ok next; health; matches "$P/next"; served "$P/next"
  [[ $(db -c "SELECT count(*) FROM hm_arena.health WHERE seen>now()-interval '45 seconds'") == 1 ]]
  echo "Version 3.1.7 OK"
  ;;
 install)
  preflight
  [[ ! -f $P/BACKUP ]]
  trap recover EXIT
  trap 'exit 1' INT TERM
  drain
  stopped=yes
  systemctl stop "$S"
  quiet
  matches "$P/previous"
  B=$(mktemp -d /root/hm317-backup.XXXXXXXX)
  printf '%s\n' "$W" > "$B/ROOT"
  for f in "${paths[@]}"; do mkdir -p "$B/${f%/*}"; cp -p "$(dest "$f")" "$B/$f"; done
  (cd "$B" && sha256sum ROOT "${paths[@]}" > SUMS)
  touch "$B/READY"; backup_ok
  echo "Backup: $B"
  printf "%s\n" "$B" > "$P/BACKUP"
  started=$(db -c "SELECT coalesce(max(extract(epoch FROM seen)),0) FROM hm_arena.health")
  [[ $started =~ ^[0-9]+([.][0-9]+)?$ ]]
  dirty=yes
  claim_ok previous
  replace_from "$P/next"
  set_claim next
  stopped=no
  systemctl start "$S"
  ready
  served "$P/next"
  for i in {1..25}; do
   if [[ $(db -c "SELECT count(*) FROM hm_arena.health WHERE extract(epoch FROM seen)>$started AND seen>now()-interval '45 seconds'") == 1 ]]; then break; fi
   sleep 1
  done
  [[ $(db -c "SELECT count(*) FROM hm_arena.health WHERE extract(epoch FROM seen)>$started AND seen>now()-interval '45 seconds'") == 1 ]]
  rm -f "$pause"
  trap - EXIT INT TERM
  echo "Version 3.1.7 OK"
  ;;
 rollback)
  for f in "${paths[@]}"; do cmp -s "$B/$f" "$P/previous/$f"; done
  backup_ok; claim_ok next; matches "$P/next"; quiet
  trap recover EXIT
  trap 'exit 1' INT TERM
  drain
  stopped=yes
  systemctl stop "$S"; quiet; matches "$P/next"
  dirty=yes
  replace_from "$B"
  set_claim previous
  stopped=no
  systemctl start "$S"; ready; served "$B"
  trap - EXIT INT TERM
  rm -f "$pause"
  echo "Version 3.1.6 restored"
  ;;
 *) echo "Usage: bash update.sh check|install|verify [web-root]; rollback <backup-path>" >&2; exit 2;;
esac
