"""Install independent /about/ sites on the existing WIP nginx hosts."""
import fcntl,hashlib,os,re,shutil,subprocess,tarfile,tempfile,time
from pathlib import Path
from urllib.request import urlopen

HM='wipgame.ru'
PSR='wiparena.ru'
BASE=Path('/srv/wip-games/about-sites')
CONF=Path('/etc/nginx/sites-enabled/wip-games')
COMMIT='4fb3dced7413dfbb5b1e42afd75f7279f4f7f985'
SITE='https://wipgame.ru/about/'
ART=['approved-hall','mobile-hall','arena-heroes','arena-monsters']
PAGE="""<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Первый среди равных — об игре</title>
<meta name="description" content="Фэнтези «три в ряд» с поединками героев и охотой на чудовищ. Играй бесплатно в браузере на телефоне и компьютере.">
<link rel="canonical" href="https://wiparena.ru/about/">
<meta property="og:title" content="Первый среди равных · Собери свою победу">
<meta property="og:type" content="website"><meta property="og:url" content="https://wiparena.ru/about/">
<meta property="og:image" content="https://wiparena.ru/about/approved-hall.webp">
<meta name="theme-color" content="#0c1423">
<style>
*{box-sizing:border-box}body{margin:0;background:#0c1423;color:#f9eed6;font:17px/1.55 system-ui,sans-serif}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:16px 6%;background:#0b1221}
header{border-bottom:1px solid #ae925c}a{color:#bbe5ff;text-underline-offset:5px}
.play{display:inline-block;background:linear-gradient(#ffe9ad,#dfae61);border:1px solid #ffedb7;box-shadow:0 5px 20px #0006,inset 0 0 0 3px #7a542242;color:#30200e;padding:12px 26px;border-radius:6px;font-weight:750;text-decoration:none}
a:hover{filter:brightness(1.14)}a:focus-visible{outline:3px solid white;outline-offset:4px}
.hero{padding:clamp(52px,9vw,140px) 7%;background:linear-gradient(90deg,#071221f7,transparent 92%),linear-gradient(0deg,#0c1423,transparent 60%),url(approved-hall.webp) center/cover}
h1,h2,strong{font:600 clamp(42px,7vw,96px)/1 Georgia,serif;margin:20px 0;text-wrap:balance;text-shadow:0 3px 10px #000}
h2{font-size:clamp(28px,4vw,40px)}strong{font-size:22px;margin:0;color:#eed39a}
p{max-width:510px;color:#e0e8f4;margin:0 0 24px}small{color:#a7dcff;font-weight:650;text-transform:uppercase;letter-spacing:.13em;font-size:13px}
.modes{display:grid;grid-template-columns:1fr 1fr;gap:24px;padding:20px 6% 44px;max-width:1500px;margin:auto}
article{background:#121f33;border:1px solid #635a49;border-radius:16px;overflow:hidden}
article img{width:100%;aspect-ratio:2.05;object-fit:cover;display:block}article div{padding:24px}
article p{margin-bottom:0}footer{justify-content:center;border-top:1px solid #36465a;text-align:center}
@media(max-width:720px){.modes{grid-template-columns:1fr;gap:16px}.hero{padding-top:36vh;background:linear-gradient(0deg,#0c1423 6%,#09121ee8 44%,transparent 90%),url(mobile-hall.webp) center top/cover}strong{font-size:17px}header .play{padding:10px 16px}body{font-size:16px}article div{padding:18px}small{letter-spacing:.06em}}
</style></head><body>
<header><strong>ПСР · 16+</strong><a class="play" href="/">Играть</a></header>
<main><section class="hero"><small>Фэнтези · Три в ряд</small>
<h1>Первый<br>среди равных</h1>
<p>Собирай ряды камней, применяй заклинания и решай, когда пустить в ход эликсир. Один удачный ход может перевернуть поединок.</p>
<a class="play" href="/">Играть бесплатно</a>
<p style="margin-top:16px">В браузере на телефоне и компьютере</p><a href="https://zaymozay-sys.github.io/world-in-pieces/transfer.html#psr">Играли на GitHub Pages? Перенести героя →</a></section>
<section class="modes" aria-label="Режимы игры">
<article><img src="arena-heroes.webp" alt=""><div><small>Поединки</small><h2>Арена героев</h2><p>Выбери героя и испытай тактику в отдельном бою. Собрать длинную линию сейчас или разрушить комбинацию соперника?</p></div></article>
<article><img src="arena-monsters.webp" alt=""><div><small>Развитие героя</small><h2>Путь охотника</h2><p>Создай героя и выбери первого монстра на карте. За победы получай опыт, развивай таланты и подбирай снаряжение для следующей охоты.</p></div></article>
</section></main>
<footer><a class="play" href="/">Начать игру</a><a href="https://wipgame.ru/about/">Другая игра · Хрупкий мир</a></footer></body></html>
"""

def check(ok,msg):
    if not ok: raise RuntimeError(msg)

def build(folder,archive,art):
    hm=folder/HM
    psr=folder/PSR
    hm.mkdir()
    psr.mkdir()
    hashes={}
    with tarfile.open(archive,'r:*') as tar:
        for m in tar:
            if not m.isfile(): continue
            name=m.name.partition('/')[2]
            if name!='index.html' and not re.fullmatch(r'(?:art|promo|icons)/[A-Za-z0-9_./-]+\.(?:jpg|png|webp)',name): continue
            dest=hm/name
            check(dest.resolve().is_relative_to(hm.resolve()) and m.size<50000000,'Unexpected asset')
            dest.parent.mkdir(parents=True,exist_ok=True)
            data=tar.extractfile(m).read()
            hashes[name]=hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
            dest.write_bytes(data)
    manifest=''.join(hashes[n]+'\t'+n+'\n' for n in sorted(hashes))
    check(hashlib.sha256(manifest.encode()).hexdigest()=='36e5052637fc17672365c025bcd7d42351d1cd0d71d2535a33ce40cbd5158c40','HM promo checksum')
    index=hm/'index.html'
    html=index.read_text().replace('https://zaymozay-sys.github.io/world-in-pieces-promo/',SITE)
    check(html.count('href="https://wipgame.ru/"')==5,'Play links')
    index.write_text(html)
    for name in ART:
        src=art/(name+'.webp')
        check(src.is_file() and src.stat().st_size>0,'Missing '+str(src))
        shutil.copyfile(src,psr/src.name)
    (psr/'index.html').write_text(PAGE)
    for path in folder.rglob('*'): path.chmod(0o755 if path.is_dir() else 0o644)
    folder.chmod(0o755)

def configure(text):
    for host in (HM,PSR):
        route=('    location = /about { return 301 /about/$is_args$args; }\n'
               '    location ^~ /about/ { alias '+str(BASE)+'/current/'+host+'/; index index.html; }')
        if route in text: continue
        pattern=r'(?m)^[ \t]*root\s+/srv/wip-games/'+re.escape(host)+r'/current/?;[^\n]*$'
        text,count=re.subn(pattern,lambda m:m[0]+'\n'+route,text)
        check(count==1,'Unexpected nginx root for '+host)
    return text

def replace(path,data):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(data)
        shutil.copystat(path,f.name)
        os.chown(f.name,path.stat().st_uid,path.stat().st_gid)
    os.replace(f.name,path)

def point(link,target):
    temp=link.with_name('next-'+str(os.getpid()))
    temp.symlink_to(target)
    os.replace(temp,link)

def reload():
    subprocess.run(['nginx','-t'],check=True)
    subprocess.run(['systemctl','reload','nginx'],check=True)

def install():
    os.umask(0o022)
    BASE.mkdir(mode=0o755,exist_ok=True)
    lock=(BASE/'.lock').open('a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    path=CONF.resolve(strict=True)
    original=path.read_bytes()
    new=configure(original.decode()).encode()
    link=BASE/'current'
    previous=link.readlink() if link.is_symlink() else None
    check(previous or not link.exists(),'Unexpected current folder')
    subprocess.run(['nginx','-t'],check=True)
    with tempfile.TemporaryDirectory(dir=BASE) as td:
        archive=Path(td)/'promo.tar.gz'
        subprocess.run(['curl','--fail','--silent','--show-error','--retry','2','--max-time','480','-o',archive,
          'https://codeload.github.com/zaymozay-sys/world-in-pieces-promo/tar.gz/'+COMMIT],check=True)
        staging=Path(td)/'public'
        staging.mkdir()
        build(staging,archive,Path('/srv/wip-games/wiparena.ru/current/art/psr'))
        check(path.read_bytes()==original,'Configuration changed')
        backup=Path('/root')/('wip-nginx-'+str(time.time_ns())+'.bak')
        backup.write_bytes(original)
        backup.chmod(0o600)
        print('Nginx backup:',backup)
        release=BASE/('v'+str(time.time_ns()))
        staging.rename(release)
        point(link,release)
        try:
            if original!=new: replace(path,new)
            reload()
            time.sleep(1)
            for host in (HM,PSR):
                for url,expected in [('/about', (release/host/'index.html').read_bytes()),('/about/'+('approved-hall.webp' if host==PSR else 'promo/bg-splash-landscape.webp'),None),('/version.json',None)]:
                    with urlopen('https://'+host+url,timeout=20) as r:
                        data=r.read()
                        check(r.status==200 and data and r.url.startswith('https://'+host+'/'),'HTTP '+url)
                        if expected is not None: check(data==expected and r.headers.get_content_type()=='text/html','Wrong page')
                        elif url.endswith('webp'): check(data[8:12]==b'WEBP','Image missing')
                        else: check(b'"v"' in data,'Game version missing')
                    print(host,url,'OK')
        except BaseException:
            if previous: point(link,previous)
            else: link.unlink()
            if original!=new and path.read_bytes()==new: replace(path,original)
            reload()
            raise
    print('ABOUT OK')

if __name__=='__main__': install()
