"""Only for fresh, disposable GitHub runners."""
import os,runpy,subprocess,json,secrets,hashlib,shutil
from urllib.request import urlopen,Request
from pathlib import Path
import invite
if os.getenv('GITHUB_ACTIONS')!='true' or Path('/srv/wip-games').exists():raise SystemExit('disposable CI only')
a=runpy.run_path('ops/accounts-install.py')
conf=''
for game,(host,v) in a['GAMES'].items():
    base=invite.ROOT/host
    folder=base/'releases'/v
    shutil.copytree('stable/dist' if game=='hm' else 'psr/original-battle-dist',folder)
    (base/'current').symlink_to(folder)
    promo=invite.ROOT/'about-sites/current'/host
    promo.mkdir(parents=True)
    (promo/'index.html').write_text('https://'+host+'/about/')
    conf+=f"""server {{
    listen 127.0.0.1:8910;
    server_name {host};
    root /srv/wip-games/{host}/current;
    location = /about {{ return 301 /about/$is_args$args; }}
    location ^~ /about/ {{ alias /srv/wip-games/about-sites/current/{host}/; index index.html; }}
}}
"""
for (site,name),data in invite.prepare().items():
    (invite.ROOT/site/'current'/name).write_bytes(data)
a['NGINX'].write_text(conf)
(a['UNITS']/'wip-games-backup.service').write_text('[Service]\nType=oneshot\nExecStart=/usr/bin/true\n')
a['run']('systemctl','daemon-reload')
def local(url,timeout):
    host,path=url[8:].split('/',1)
    return urlopen(Request('http://127.0.0.1:8910/'+path,headers={'Host':host}),timeout=timeout)
def probe(host,path,status=200):
    try:r=local('https://'+host+path,20)
    except a['HTTPError'] as e:r=e
    assert r.code==status,(host,path,r.code)
    return r.read()
a['install'].__globals__['probe']=probe
a['install']()
a['install']()
def sql(q):
    return subprocess.check_output(['runuser','-u','wip_auth','--','psql','-XAtq','-d','wip_auth','-v','ON_ERROR_STOP=1','-c',q],text=True).strip()
uid=sql("INSERT INTO identity_v1.accounts(email) VALUES('ci@example.invalid') RETURNING id")
def token(game):
    t=secrets.token_hex(32)
    h=hashlib.sha256(t.encode()).hexdigest()
    sql(f"INSERT INTO identity_v1.sessions(token_hash,account_id,game,expires_at) VALUES(decode('{h}','hex'),'{uid}','{game}',now()+interval '1 day')")
    return t
def call(host,t,path,body=None,method='POST',expected=200):
    req=Request('http://127.0.0.1:8910/api/v1/'+path,headers={'Host':host,'Origin':'https://'+host,'Cookie':'__Host-wip='+t,'Content-Type':'application/json'},data=None if body is None else json.dumps(body).encode(),method=method if body is not None else 'GET')
    try:r=urlopen(req,timeout=15)
    except a['HTTPError'] as e:r=e
    assert r.status==expected,(path,r.status)
    return json.load(r)
for game,(site,v) in a['GAMES'].items():
    first,second=token(game),token(game)
    call(site,'','request',{'email':'ci@example.invalid'},expected=503)
    assert call(site,first,'save')['save'] is None
    p={'coins':10,'items':[],'loadout':{},'xp':20} if game=='hm' else dict(version=1,name='Иван',id='test',gender='m',faction='elf',xp=90,wins=1)
    assert call(site,first,'save',dict(account=uid,expected=0,profile=p),'PUT')['revision']==1
    assert call(site,second,'save')['save']['profile']==p
    call(site,second,'save',dict(account=uid,expected=0,profile=p),'PUT',409)
    call(site,first,'revoke',dict(account=uid,target='others'))
    call(site,second,'devices',expected=401)
    call('wipgame.ru' if game=='psr' else 'wiparena.ru',first,'devices',expected=401)
    print(game,'two sessions / isolation / saves / conflict / revoke OK')
