"""Enable login only after successful interactive SMTP verification."""
import fcntl,getpass,hashlib,json,os,re,runpy,secrets,shutil,sys,tempfile,time
from pathlib import Path
from urllib.request import urlopen
from urllib.error import HTTPError
ops=Path(__file__).resolve().parent
base=runpy.run_path(str(ops/'accounts-install.py'))
APP,UNITS,SOURCE,GAMES,ROOT,NGINX,require,run,write=[base[k] for k in 'APP UNITS SOURCE GAMES ROOT NGINX require run write'.split()]
secret=Path('/etc/wip-accounts/mail.json')
bundle=runpy.run_path(str(SOURCE/'bundle.py'))['bundle']
services=['wip-'+kind+'-'+g+'.service' for kind in ('id','api') for g in GAMES]

def client(game,site,v):
    folder=ROOT/site/'releases'/v
    require((ROOT/site/'current').resolve()==folder and json.loads((folder/'version.json').read_bytes())['v']==v,'Release changed')
    html=(folder/'index.html').read_text()
    start=html.index('<script id="wip-guest-v1">')
    html=html[:start]+html[html.index('</script>',start)+9:]
    js=bundle(game)
    if game=='hm':
        needle='  function mount(){'
        require(js.count(needle)==1,'Unexpected binding')
        js=js.replace(needle,(SOURCE/'legacy-sync.js').read_text()+'\n'+needle)
    else:
        # Reuse the same validated arena import and the save callback as the release builder.
        with tempfile.TemporaryDirectory() as td:
            tmp=Path(td)
            for name in ('psr-isolation.js','psr-battle-host.js','index.html'):shutil.copyfile(folder/name,tmp/name)
            run('/usr/bin/python3','-I',SOURCE/'bundle.py',tmp)
            js=(tmp/'psr-isolation.js').read_text()
        html=html.replace("connect-src 'none';","connect-src https://wiparena.ru/api/v1/;")
        require('connect-src https://wiparena.ru/api/v1/;' in html,'Missing CSP')
        hook=(SOURCE/'guest.js').read_text().split('  if(arena){',1)[1].split('  installCabinet(',1)[0]
        js+='\n;(()=>{'+hook.rsplit('}',1)[0]+'})();\n'
    name='wip-login-'+hashlib.sha256(js.encode()).hexdigest()[:16]+'.js'
    if game=='hm':
        require(html.count('<head>')==1,'Missing head')
        html=html.replace('<head>','<head><script src="'+name+'"></script>')
    else:
        html,count=re.subn(r'src="psr-isolation\.js[^"]*"','src="'+name+'"',html)
        require(count==1,'Unexpected PSR client')
    return {folder/name:js.encode(),folder/'index.html':html.encode()}

def settings():
    require(sys.stdin.isatty(),'Interactive terminal required')
    sender=input('Timeweb email [noreply@wipgame.ru]: ').strip() or 'noreply@wipgame.ru'
    require(re.fullmatch(r'[A-Za-z0-9._+-]+@wipgame\.ru',sender),'Expected wipgame.ru mailbox')
    password=getpass.getpass('SMTP password (hidden): ')
    require(password,'Empty password')
    config=dict(sender=sender,host='smtp.timeweb.ru',password=password,key=secrets.token_hex(32))
    try:runpy.run_path(str(SOURCE/'smtp.py'))['connect'](config).close()
    except Exception:raise SystemExit('SMTP verification failed. No changes applied.') from None
    return config

def probe():
    for game,(site,_) in GAMES.items():
        with urlopen('https://'+site+'/api/v1/status',timeout=20) as r:
            require(json.load(r)==dict(game=game,ready=True,login=True),'Unexpected status')
        try:urlopen('https://'+site+'/api/v1/save',timeout=20)
        except HTTPError as err:require(err.code==401,'Expected 401')
        else:raise RuntimeError('Guest data exposed')
        with urlopen('https://'+site+'/?check='+str(time.time_ns()),timeout=20) as r:
            require(b'wip-login-' in r.read(),'Client missing')
        print(site,'login ready / guest blocked')

def install(config):
    require((APP/'installed').is_file() and not secret.exists(),'Guest installation required')
    files={}
    for game,(site,v) in GAMES.items():files.update(client(game,site,v))
    for name in ('runtime.cjs','mail.cjs','smtp.py'):
        files[APP/name]=(SOURCE/name).read_bytes()
    for svc in services:
        path=UNITS/(svc+'.d')/'login.conf'
        require(not path.exists(),'Existing override')
        data='[Service]\nEnvironment=WIP_LOGIN=1\n'
        if svc.startswith('wip-id-'):
            data+='RestrictAddressFamilies=\nRestrictAddressFamilies=AF_UNIX AF_INET AF_INET6\nLoadCredential=mail.json:'+str(secret)+'\n'
        files[path]=data.encode()
    conf=NGINX.resolve(strict=True)
    text=conf.read_text()
    marker='    location ^~ /api/v1/ {'
    require(text.count(marker)==2 and 'wip_login_limit' not in text,'Unexpected API configuration')
    text='map $uri $wip_login_key { default ""; /api/v1/request $binary_remote_addr; /api/v1/verify $binary_remote_addr; }\nlimit_req_zone $wip_login_key zone=wip_login_limit:1m rate=10r/m;\n'+text.replace(marker,marker+'\n        limit_req zone=wip_login_limit burst=6 nodelay;\n        limit_req_status 429;')
    files[conf]=text.encode()
    run('systemctl','start','wip-games-backup.service','wip-db-backup.service')
    backup=Path('/root')/('wip-login-'+str(time.time_ns()))
    backup.mkdir(mode=0o700)
    print('Backup:',backup)
    old={}
    for path in files:
        require(not path.is_symlink(),'Unexpected symlink')
        if path.exists():
            dest=backup/path.relative_to('/')
            dest.parent.mkdir(parents=True,exist_ok=True)
            shutil.copy2(path,dest)
            old[path]=dest
    secret.parent.mkdir(mode=0o700,exist_ok=True)
    applied=[]
    try:
        with os.fdopen(os.open(secret,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'w') as f:json.dump(config,f)
        for path,data in files.items():
            if path.name=='index.html':continue
            path.parent.mkdir(parents=True,exist_ok=True)
            write(path,data)
            applied.append(path)
            if path.suffix in ('.js','.cjs'):run(base['NODE']/'node','--check',path)
        run('nginx','-t')
        run('systemctl','reload','nginx')
        run('systemctl','daemon-reload')
        run('systemctl','restart',*services)
        for path,data in files.items():
            if path.name=='index.html':
                require(path.read_bytes()==old[path].read_bytes(),'Client changed')
                write(path,data)
                applied.append(path)
        time.sleep(1)
        probe()
    except BaseException:
        for path in reversed(applied):
            if path in old:write(path,old[path].read_bytes())
            else:path.unlink(missing_ok=True)
        secret.unlink(missing_ok=True)
        run('systemctl','daemon-reload')
        run('systemctl','restart',*services)
        run('systemctl','reload','nginx')
        raise

if __name__=='__main__':
    config=settings()
    with open('/run/wip-update.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        base['verify']()
        install(config)
    print('LOGIN OK')
