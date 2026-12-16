"""Install isolated API sockets and guest cabinets on the two published builds."""
import fcntl,json,os,re,shutil,subprocess,tempfile,time
from pathlib import Path
from urllib.request import urlopen
from urllib.error import HTTPError

SOURCE=Path(__file__).resolve().parents[1]/'server/accounts'
APP=Path('/opt/wip-accounts-1')
NODE=Path('/opt/wip-runtime/node24/bin')
NGINX=Path('/etc/nginx/sites-enabled/wip-games')
UNITS=Path('/etc/systemd/system')
ROOT=Path('/srv/wip-games')
GAMES={'hm':('wipgame.ru','2.9.8'),'psr':('wiparena.ru','1.1.3')}

def run(*cmd):
    subprocess.run(cmd,check=True,cwd='/')

def require(ok,msg):
    if not ok:raise RuntimeError(msg)

def write(path,data):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(data)
        os.fchmod(f.fileno(),0o644)
        if path.exists():
            os.fchown(f.fileno(),path.stat().st_uid,path.stat().st_gid)
            os.fchmod(f.fileno(),path.stat().st_mode&0o777)
    os.replace(f.name,path)

def units(kind,game):
    name='wip-'+kind+'-'+game
    owner='wip_'+game if kind=='id' else 'www-data'
    role='wip_auth' if kind=='id' else 'wip_'+game
    return {
        name+'.socket':f"""[Unit]
Description=WIP {kind} {game} private socket
[Socket]
ListenStream=/run/{name}.sock
SocketUser={owner}
SocketMode=0600
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
""",name+'.service':f"""[Unit]
Description=WIP {kind} {game}
After=postgresql.service
Requires={name}.socket
[Service]
User={role}
WorkingDirectory={APP}
ExecStart={NODE}/node {APP}/runtime.cjs {kind} {game}
Restart=on-failure
RestartSec=4
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
PrivateDevices=yes
RestrictAddressFamilies=AF_UNIX
CapabilityBoundingSet=
UMask=0077
MemoryMax=180M
TasksMax=32
"""}

def cabinet(game,html):
    marker='<script id="wip-guest-v1">'
    require('wip-invitations-v1' in html and html.count('</body>')==1,'Expected invite build')
    require(marker not in html and 'id="wip-account"' not in html,'Cabinet already installed')
    source='\n'.join((SOURCE/f).read_text() for f in ['cabinet.js','guest.js'])
    require('</script' not in source.lower(),'Unsafe inline source')
    return html.replace('</body>',marker+"(()=>{\n"+source+"\nguestCabinet('"+game+"')})();</script>\n</body>")

def prepare():
    conf=NGINX.resolve(strict=True)
    text=conf.read_text()
    files={}
    allunits={}
    for game,(site,version) in GAMES.items():
        base=ROOT/site
        release=(base/'current').resolve(strict=True)
        require(release==base/'releases'/version and json.loads((release/'version.json').read_bytes())['v']==version,'Unexpected release '+site)
        path=release/'index.html'
        require(not path.is_symlink(),'Unexpected index link')
        files[path]=cabinet(game,path.read_text()).encode()
        for kind in ('id','api'):allunits.update(units(kind,game))
        anchor='    location = /about { return 301 /about/$is_args$args; }'
        key=anchor+'\n    location ^~ /about/ { alias /srv/wip-games/about-sites/current/'+site+'/; index index.html; }'
        require(text.count(key)==1,'Missing about configuration '+site)
        block=f"""
    location ^~ /api/v1/ {{
        client_max_body_size 2100k;
        proxy_pass http://unix:/run/wip-api-{game}.sock:;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_read_timeout 20s;
        proxy_cache off;
        access_log off;
    }}"""
        text=text.replace(key,key+block)
    require('location ^~ /api/v1/' not in conf.read_text(),'API location already present')
    files[conf]=text.encode()
    for name in allunits:
        require(not (UNITS/name).exists(),'Unit already installed '+name)
    return files,allunits

def probe(site,path,status=200):
    try:r=urlopen('https://'+site+path,timeout=25)
    except HTTPError as error:r=error
    with r:
        require(r.status==status and r.url.startswith('https://'+site+'/'),'Unexpected HTTP response '+site+path)
        return r.read()

def verify():
    for game,(site,v) in GAMES.items():
        require(json.loads(probe(site,'/api/v1/status'))=={'ready':True,'login':False,'game':game},'Status')
        for endpoint in ('save','history','devices'):
            require(json.loads(probe(site,'/api/v1/'+endpoint,401))['error']=='unauthorized','Guest access')
        require(json.loads(probe(site,'/version.json'))['v']==v,'Wrong release')
        require(b'wip-guest-v1' in probe(site,'/?check='+str(time.time_ns())),'Guest UI')
        require(('https://'+site+'/about/').encode() in probe(site,'/about/'),'Promo')
        print(site,'API / guest / saves protected / game / promo OK',flush=True)

def install():
    os.umask(0o022)
    with open('/run/wip-update.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        install_locked()

def install_locked():
    if APP.exists():
        require((APP/'installed').is_file(),'Unexpected install folder')
        verify()
        return
    files,allunits=prepare()
    run('nginx','-t')
    run('systemctl','start','wip-db-backup.service')
    run('systemctl','start','wip-games-backup.service')
    backup=Path('/root')/('wip-accounts-'+str(time.time_ns()))
    backup.mkdir(mode=0o700)
    print('Backup:',backup,flush=True)
    old={}
    for path in files:
        dest=backup/path.relative_to('/')
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(path,dest)
        old[path]=dest
    run('runuser','-u','wip_auth','--','psql','-X','-w','-v','ON_ERROR_STOP=1','-d','wip_auth','-c',
        'SET lock_timeout=\'5s\'; ALTER TABLE identity_v1.sessions ADD COLUMN IF NOT EXISTS device text')
    os.environ['PATH']=str(NODE)+':/usr/sbin:/usr/bin:/sbin:/bin'
    sockets=[n for n in allunits if n.endswith('.socket')]
    applied=[]
    added=[]
    APP.mkdir()
    try:
        for f in ['api.cjs','login.cjs','cloud.cjs','runtime.cjs']:
            write(APP/f,(SOURCE/f).read_bytes())
            run(NODE/'node','--check',APP/f)
        run(NODE/'npm','install','--prefix',APP,'--ignore-scripts','--no-audit','--no-fund','--save-exact','pg@8.13.1')
        for name,data in allunits.items():
            write(UNITS/name,data.encode())
            added.append(name)
        run('systemctl','daemon-reload')
        run('systemctl','enable','--now',*sockets)
        for game in GAMES:
            run('curl','-fsS','--max-time','20','--unix-socket','/run/wip-api-'+game+'.sock','http://localhost/api/v1/status')
        for path,data in files.items():
            require(path.read_bytes()==old[path].read_bytes(),'File changed '+str(path))
            write(path,data)
            applied.append(path)
        run('nginx','-t')
        run('systemctl','reload','nginx')
        time.sleep(1)
        verify()
        (APP/'installed').touch()
    except BaseException:
        for path in reversed(applied):
            if path.read_bytes()==files[path]:write(path,old[path].read_bytes())
        if applied:subprocess.run(['systemctl','reload','nginx'])
        if added:
            subprocess.run(['systemctl','disable','--now',*[n for n in added if n in sockets]])
            subprocess.run(['systemctl','stop',*[n for n in added if n.endswith('.service')]])
            for name in added:(UNITS/name).unlink(missing_ok=True)
            subprocess.run(['systemctl','daemon-reload'])
        shutil.rmtree(APP)
        print('Installation failed, rollback attempted')
        raise

if __name__=='__main__':
    install()
    print('ACCOUNTS OK / EMAIL OFF')
