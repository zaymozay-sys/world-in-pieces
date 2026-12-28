#!/bin/bash
set -euo pipefail
[[ $1 =~ ^[a-f0-9]{40}$ ]]
web=/opt/wip-hm-network/web-$1
base=https://raw.githubusercontent.com/zaymozay-sys/world-in-pieces/$1/tools
if ! test -f "$web/.complete"; then
 curl -fsSL "$base/hm-online-build.py" -o "/root/build-$1.py"
 python3 "/root/build-$1.py" "$web" "$1"
 touch "$web/.complete"
fi
cd /opt/wip-hm-network/current
id=qa_restart_$(openssl rand -hex 16)
db(){ runuser -u hm_qa_test -- psql -XAtq -v ON_ERROR_STOP=1; }
probe(){
runuser -u hm_qa_test -- env NODE_PATH=/opt/wip-accounts-1/node_modules /opt/wip-runtime/node24/bin/node - "$id" "$1" <<'NODE'
const pool=new (require('pg').Pool)({host:'/var/run/postgresql',database:'hm_qa_test',user:'hm_qa_test'});
(async()=>{
 const store=await require('./server/accounts/hm-hero-store.cjs').openHeroStore(pool);
 const id=process.argv[2];
 if(process.argv[3]==='create'){
  await store.create(id,{name:'Restart',gender:'m',faction:'human'});
  await store.action(id,{kind:'accept',value:'first-blood',revision:1,requestId:crypto.randomUUID()});
  await store.action(id,{kind:'hunt',value:'rat',revision:2,requestId:crypto.randomUUID()});
 }
 const h=await store.load(id);
 const snapshot=await store.campaign(id);
 if(process.argv[3]==='create'){
  snapshot.data.wins=42;
  const cmd={...snapshot,request:crypto.randomUUID()};
  const saved=await store.campaign(id,cmd);
  require('assert').deepStrictEqual(saved,await store.campaign(id,cmd));
  await require('assert').rejects(store.campaign(id,{...cmd,request:crypto.randomUUID()}),/stale-revision/);
 }
 const copy=await store.campaign(id);
 if(copy.data.wins!==42)throw Error('Missing campaign');
 h.campaign=copy;
 if(h.revision!==3||!h.profile.accepted['first-blood']||!h.profile.pve)throw Error('Missing probe');
 console.log(require('crypto').createHash('sha256').update(JSON.stringify(h)).digest('hex'));
})().finally(()=>pool.end());
NODE
}
cleanup(){ echo "delete from hm_hero_v1.operations where account_id='$id';delete from hm_hero_v1.characters where account_id='$id'" | db; }
trap cleanup EXIT
before=$(probe create)
systemctl restart wip-hm-network
sleep 2
systemctl is-active wip-hm-network
test "$before" = "$(probe read)"
echo RESTART_OK
conf=$(readlink -f /etc/nginx/sites-enabled/wip-games)
bak=/root/wip-before-$1-$(date +%s)
cp -p "$conf" "$bak"
rollback(){ trap - ERR; cp -p "$bak" "$conf"; nginx -t && systemctl reload nginx; }
trap rollback ERR
python3 - "$conf" "$web" <<'PY'
import sys,pathlib,re
p=pathlib.Path(sys.argv[1])
s=p.read_text()
key='    root /srv/wip-games/wipgame.ru/current;'
assert s.count(key)==1
s=re.sub(r'\n    # HM ONLINE BEGIN.*?# HM ONLINE END','',s,flags=re.S)
assert 'location ^~ /online/' not in s
block="""
    # HM ONLINE BEGIN
    location ^~ /online/ {
        alias WEB/;
        index index.html;
        gzip on;
        gzip_vary on;
        gzip_min_length 1024;
        gzip_comp_level 5;
        gzip_types application/javascript text/javascript text/css application/manifest+json image/svg+xml;
        add_header Cache-Control "no-store" always;
        add_header X-Robots-Tag "noindex" always;
    }
    location ^~ /qa/hm/ {
        client_max_body_size 1m;
        proxy_pass http://127.0.0.1:18144;
        proxy_set_header Host $host;
        proxy_cache off;
        add_header Cache-Control "no-store" always;
    }
    # HM ONLINE END"""
p.write_text(s.replace(key,key+block.replace('WEB',sys.argv[2])))
PY
nginx -t
systemctl reload nginx
sleep 1
get(){ curl --resolve wipgame.ru:443:127.0.0.1 -sS "https://wipgame.ru$1" "${@:2}"; }
get /online/ -f | cmp - "$web/index.html"
get /online/game.js -f | cmp - "$web/game.js"
get /online/battle.js -f | cmp - "$web/battle.js"
get /online/screen.js -f | cmp - "$web/screen.js"
test "$(get /qa/hm/hero -o /dev/null -w '%{http_code}')" = 401
get / -f -o /dev/null
trap - ERR
echo ONLINE_OK
