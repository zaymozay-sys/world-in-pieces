"""Invite-only bridge for the two published static builds. No account changes."""
from pathlib import Path
from urllib.request import urlopen
import os,fcntl,json,shutil,tempfile,time,subprocess

ROOT=Path('/srv/wip-games')
SITES={'wipgame.ru':'2.9.8','wiparena.ru':'1.1.3'}
BYPASS="if (u.pathname === '/about' || u.pathname.startsWith('/about/')) return;"
START='<script id="wip-invitations-v1">'
SCRIPT=START+"""
(()=>{
 const arena=location.hostname==='wiparena.ru',url=arena?'https://wiparena.ru/about':'https://wipgame.ru/about';
 const en=!arena&&document.documentElement.lang==='en';
 function mount(){
   const parent=arena?document.getElementById('psr-export-save')?.parentElement:document.getElementById('mm-sub-help');
   if(!parent||document.getElementById('invite-friend'))return;
   const add=(id,label,fn)=>{
     const b=document.createElement('button');
     b.type='button';b.id=id;b.textContent=label;b.onclick=fn;
     if(arena)b.className='psr-small-action';
     parent.append(b);return b;
   };
   add('invite-about',en?'About the game':'Об игре',()=>window.open(url,'_blank','noopener,noreferrer'));
   const label=en?'Invite a friend':'Пригласить друга';
   const b=add('invite-friend',label,async()=>{
     if(navigator.share){
       try{await navigator.share({title:arena?'Первый среди равных':en?'World in Pieces':'Хрупкий мир',url});return}
       catch(e){if(e.name==='AbortError')return}
     }
     try{
       await navigator.clipboard.writeText(url);
       b.textContent=en?'Link copied':'Ссылка скопирована';
       setTimeout(()=>b.textContent=label,2200);
     }catch{window.prompt(en?'Copy the link':'Скопируйте ссылку',url)}
   });
 }
 if(arena)new MutationObserver(changes=>{
   if(changes.some(c=>Array.from(c.addedNodes).some(n=>n.nodeType===1&&(n.id==='psr-export-save'||n.querySelector('#psr-export-save')))))mount();
 }).observe(document.body,{childList:true,subtree:true});
 mount();
})();
</script>
"""

def require(ok,message):
    if not ok:raise RuntimeError(message)

def prepare():
    result={}
    for site,version in SITES.items():
        base=ROOT/site
        path=(base/'current').resolve(strict=True)
        require(path==base/'releases'/version and json.loads((path/'version.json').read_bytes())['v']==version,'Unexpected build '+site)
        html=(path/'index.html').read_text()
        require(html.count('</body>')==1 and 'script-src' not in html,'Unexpected HTML')
        if site=='wipgame.ru':
            require('mm-sub-help' in html,'Missing help menu')
            sw=(path/'sw.js').read_text()
            marker="if (u.origin !== location.origin) return;"
            require(marker in sw,'Unexpected service worker')
            if BYPASS not in sw:sw=sw.replace(marker,marker+'\n  '+BYPASS,1)
            result[(site,'sw.js')]=sw.encode()
        else:
            require('psr-export-save' in (path/'psr-battle-host.js').read_text(),'Missing settings')
        if START not in html:html=html.replace('</body>',SCRIPT+'</body>')
        require(html.count(START)==1 and SCRIPT in html,'Unexpected invite script')
        result[(site,'index.html')]=html.encode()
    return result

def write(path,data):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(data)
        os.fchmod(f.fileno(),0o644)
    os.replace(f.name,path)

def fetch(site,name):
    with urlopen('https://'+site+'/'+name+'?check='+str(time.time_ns()),timeout=20) as r:
        require(r.status==200 and r.url.startswith('https://'+site+'/'),'Wrong response')
        return r.read()

def install():
    lock=open('/run/wip-update.lock','a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    changes=prepare()
    for site in SITES:
        require(('https://'+site+'/about/').encode() in fetch(site,'about/'),'Missing about '+site)
    subprocess.run(['systemctl','start','wip-games-backup.service'],check=True)
    backup=Path('/root')/('wip-invite-'+str(time.time_ns()))
    backup.mkdir(mode=0o700)
    print('Backup:',backup)
    written={}
    try:
        for (site,name),data in changes.items():
            path=ROOT/site/'releases'/SITES[site]/name
            require(not path.is_symlink() and (ROOT/site/'current').resolve()==path.parent,'Changed release')
            if path.read_bytes()==data:continue
            old=backup/(site+'-'+name)
            shutil.copy2(path,old)
            written[path]=old
            write(path,data)
        for (site,name),data in changes.items():
            require(fetch(site,'' if name=='index.html' else name)==data,'Check failed '+site+' '+name)
            print(site,name,'OK')
    except BaseException:
        for path,old in written.items():write(path,old.read_bytes())
        print('ROLLED BACK')
        raise
    print('INVITE OK')

if __name__=='__main__':install()
