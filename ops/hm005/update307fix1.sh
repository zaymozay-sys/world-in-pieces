#!/usr/bin/env bash
# HM 3.0.7 -> maintenance candidate. No database writes or migrations.
set -Eeuo pipefail
[[ $EUID == 0 ]] || { echo "Run as root on the HM server" >&2; exit 2; }
case "${1:-install}" in install|check|rollback) ;; *) echo "Usage: $0 [check|install|rollback]" >&2; exit 2;; esac
[[ $# -le 1 ]]
umask 077
exec 9>/run/hm-deploy.lock
flock -n 9
stage=preflight
trap 'echo "STOP: $stage, line $LINENO, exit $?" >&2' ERR
B=$(cd "$(dirname "$0")" && pwd)
S=wip-hm-network
verify_snapshot(){
 (cd "$B" && sha256sum -c --status files.tar.sha256) || return
 tar -tf "$B/files.tar" >/dev/null
}
restore_files(){
 verify_snapshot || return
 tar -C / -xpf "$B/files.tar" || return
 tar -C / -df "$B/files.tar"
}
probe(){
 local route url code pass
 for route in hero status history; do
  for url in "http://127.0.0.1:18144/qa/hm/$route" "https://wipgame.ru/qa/hm/$route"; do
   for pass in {1..20}; do
    code=$(curl -q -s --noproxy '*' --max-time 3 --resolve wipgame.ru:443:127.0.0.1 -H 'Host: wipgame.ru' -o /dev/null -w '%{http_code}' "$url") || code=000
    if [[ $code == 401 ]]; then break; fi
    echo "WAIT $pass $url HTTP $code"
    sleep 1
   done
   if [[ $code != 401 ]]; then echo "FAIL $url HTTP $code"; return 1; fi
  done
  echo "$route: 401 direct + nginx OK"
 done
}
if [[ ${1:-} == rollback ]]; then
 [[ $B == /root/hm307fix1-backup.* && -O $B && ! -L $B && $(stat -c '%a' "$B") == 700 ]] || exit 2
 (cd / && sha256sum -c --status "$B/installed.sha256") || { echo "Installed files no longer match this update. Rollback stopped." >&2; exit 3; }
 restore_files
 systemctl restart "$S"
 probe
 echo "Restored $B; API available"
 exit
fi

D=$(cd "$(dirname "$0")" && pwd)
N=/opt/wip-runtime/node24/bin/node
[[ -x $N ]] || N=$(command -v node)
T=$(mktemp -d /root/hm307fix1.XXXXXX)
trap 'rm -rf "$T"' EXIT
if [[ -f $D/core/server/accounts/hm-live.cjs ]]; then P=$D; else
 P=$T/pkg
 "$N" "$D/package.cjs" "$D/../.." "$P"
fi
web(){ curl -fsS --max-time 20 --resolve wipgame.ru:443:127.0.0.1 "https://wipgame.ru/online/$1"; }
web campaign.js >"$T/live"
grep -Fq "game.js?hm307'" "$T/live" || { echo "Expected live HM 3.0.7"; exit 1; }
web arena.html >"$T/arena-live"
mapfile -t dirs < <(find /opt /srv /var/www -name campaign.js -type f 2>/dev/null | while read -r f; do
 d=$(dirname "$f")
 if [[ -f $d/arena.html && -f $d/battle.js ]] && cmp -s "$f" "$T/live" && cmp -s "$d/arena.html" "$T/arena-live"; then echo "$d"; fi
done)
[[ ${#dirs[@]} == 1 ]] || { echo "Cannot identify unique live /online/"; exit 1; }
W=${dirs[0]}
systemctl is-active --quiet "$S"
pid=$(systemctl show "$S" -p MainPID --value)
R=$(realpath -e "/proc/$pid/cwd")
[[ $R == /opt/* ]]
grep -aq 'server/accounts/hm-live.cjs' "/proc/$pid/cmdline"
core=(server/accounts/hm-live.cjs tools/hm-authoritative-matchmaking.cjs tools/hm-authoritative-pg-rows.cjs)
files=(campaign.js game.js battle.js hm-network-lobby.js hm-network-lobby-ui.js arena.html battle.html index.html)
paths=()
for f in "${core[@]}"; do
 [[ -f $R/$f && ! -L $R/$f ]]
 [[ -f $P/core/$f && ! -L $P/core/$f ]]
 "$N" --check "$P/core/$f"
 paths+=("${R#/}/$f")
done
for f in "${files[@]}"; do
 [[ -f $W/$f && ! -L $W/$f ]]
 [[ -f $P/online/$f && ! -L $P/online/$f ]]
 web "$f" | cmp - "$W/$f"
 paths+=("${W#/}/$f")
done
grep -Fq "database:'wip_hm'" "$R/server/accounts/hm-live.cjs"
grep -Fq "database:'wip_hm'" "$P/core/server/accounts/hm-live.cjs"
if grep -rEq 'hm_qa_test|hm_match_rows_qa|hm_server_heroes' "$P/core" "$P/online"; then echo 'Unexpected storage'; exit 1; fi
dbcheck(){
 (cd / && runuser -u hm_arena -- psql -XAt -h /var/run/postgresql -d wip_hm -v ON_ERROR_STOP=1 <<'SQL'
BEGIN READ ONLY;
SELECT current_database() WHERE current_user='hm_arena'
 AND EXISTS (SELECT 1 FROM hm_arena.lobby WHERE id=1);
SELECT campaign,revision FROM hm_arena.cards LIMIT 0;
SELECT record FROM hm_arena.rooms LIMIT 0;
ROLLBACK;
SQL
 ) | grep -x wip_hm
}
dbcheck
echo "Online: $W; server: $R"

stage=baseline
probe
if [[ ${1:-} == check ]]; then
 echo 'Preflight OK; no deployment or database writes performed.'
 exit
fi
stage=backup
B=$(mktemp -d /root/hm307fix1-backup.XXXXXX)
echo "Backup: $B"
cp "$D/update307fix1.sh" "$B/update307fix1.sh"
tar -C / -cpf "$B/files.tar" "${paths[@]}"
(cd "$B" && sha256sum files.tar >files.tar.sha256)
verify_snapshot
tar -C / -df "$B/files.tar"
restore(){
 trap - ERR INT TERM
 echo "FAILED $stage line $1. Restoring $B" >&2
 if ! restore_files; then
  echo "Rollback file verification failed: $B" >&2
  exit 2
 fi
 systemctl restart "$S"
 probe
 echo 'Rolled back, API available'
 exit 1
}
trap 'if (( BASH_SUBSHELL == 0 )); then restore "$LINENO"; else exit 1; fi' ERR INT TERM
stage=server-files
replace(){
 local tmp
 tmp=$(mktemp -- "$2.hm307fix1.XXXXXX")
 cat -- "$1" >"$tmp"
 chown --reference="$2" "$tmp"
 chmod --reference="$2" "$tmp"
 mv -fT -- "$tmp" "$2"
}
for f in "${core[@]}"; do replace "$P/core/$f" "$R/$f"; done
stage=restart
systemctl restart "$S"
stage=network-ready
probe
stage=web-files
for f in "${files[@]}"; do replace "$P/online/$f" "$W/$f"; done
for f in "" "${files[@]}"; do stage="web-check:/online/$f"; web "$f" | cmp - "$P/online/${f:-index.html}"; done
stage=final-service-check
systemctl is-active --quiet "$S"
stage=final-db-check
dbcheck
stage=record-installed-checksums
(cd / && sha256sum -- "${paths[@]}") >"$B/installed.sha256"
trap - ERR INT TERM
echo "HM maintenance candidate OK. Backup: $B"
