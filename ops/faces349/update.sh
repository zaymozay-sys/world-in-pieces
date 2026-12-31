#!/bin/bash
set -Eeuo pipefail
umask 077
cd "$(dirname "$0")"
test "$EUID" = 0
exec 9>/run/hm-deploy.lock
flock -n 9
B=/root/hm-winter27
W=$(cat "$B/webroot")
A=$(cat "$B/apiroot")
S=wip-api-hm.service
N=/opt/wip-runtime/node24/bin/node
[[ $W =~ ^/(opt|srv|var/www)/[A-Za-z0-9_./-]+$ && $A =~ ^/opt/[A-Za-z0-9_./-]+$ ]]
[[ $(realpath -e "$W") == "$W" && $(realpath -e "$A") == "$A" ]]
[[ $(realpath -e "$(systemctl show "$S" -p WorkingDirectory --value)") == "$A" ]]
K=$W/knights349.webp
web(){ curl -qfsS --max-time 20 --noproxy '*' --resolve wipgame.ru:443:127.0.0.1 "https://wipgame.ru/$1"; }
health(){
 for t in {1..12}; do
  if systemctl is-active --quiet "$S" && web api/v1/winter-ready | grep -q '"winter":true' && web api/v1/status | grep -q '"ready":true';then return 0;fi
  sleep 1
 done
 return 1
}
put(){
 local temp
 temp=$(mktemp "$2.tmp.XXXXXXXX")
 cp -a "$2" "$temp"
 cat "$1" > "$temp"
 mv -fT "$temp" "$2"
}
apply(){
 put "$1/api.cjs" "$A/api.cjs"
 for f in game.js campaign.js index.html;do put "$1/$f" "$W/$f";done
 systemctl restart "$S"
 health
}
original(){
 sha256sum --quiet -c "$B/installed"
 [[ ! -e $K && ! -L $K ]]
}
verify(){
 health
 for f in game.js campaign.js index.html;do web "online/$f" | cmp - "next/$f";done
 web online/knights349.webp | cmp - knights.webp
 web online/winter/ | cmp - "$W/winter/index.html"
 cmp "$A/api.cjs" next/api.cjs
 sha256sum --quiet -c retained
}
restore(){
 apply old
 if [[ -f $K ]];then cmp knights.webp "$K"; mv "$K" "retired-$$.webp";fi
 original
 echo RESTORED
}
case "$1" in
pre)
 original
 health
 mkdir old next
 cp -a "$A/api.cjs" "$W"/{game.js,campaign.js,index.html} old/
 sha256sum "$B/link" "$B/webroot" "$B/apiroot" "$W"/winter/{m.png,f.png,index.html} > retained
 python3 stage.py
 for f in next/*.js next/api.cjs; do "$N" --check "$f";done
 (cd /;runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
 pg_restore -l wip_hm.dump > contents
 grep -q 'TABLE DATA cloud_v1 winter27 ' contents
 pg_restore --exit-on-error -f /dev/null wip_hm.dump
 original
 sha256sum old/* next/* knights.webp retained update.sh wip_hm.dump > backup.sha
 echo BACKUP_OK
 ;;
install)
 sha256sum --quiet -c backup.sha
 sha256sum --quiet -c retained
 original
 trap 'rc=$?; trap - EXIT; if ((rc));then echo INSTALL_FAILED; restore;fi;exit "$rc"' EXIT
 install -m 644 knights.webp "$K"
 apply next
 verify
 sha256sum "$A/api.cjs" "$W"/{game.js,campaign.js,index.html} "$K" > installed
 trap - EXIT
 echo FACES_INSTALLED
 ;;
check)
 sha256sum --quiet -c backup.sha
 sha256sum --quiet -c installed
 verify
 echo FACES_OK
 ;;
rollback)
 sha256sum --quiet -c backup.sha
 sha256sum --quiet -c installed
 restore
 mv installed rolled-back
 ;;
*) exit 2;;
esac
