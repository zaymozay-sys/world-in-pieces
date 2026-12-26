"""python tests/hm310.py OLD_PACKAGE NEW_PACKAGE [legacy-sw.js]"""
import json, sys, threading, os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

old, new = map(Path, sys.argv[1:3])
package = old
legacy = Path(sys.argv[3]).read_text() if len(sys.argv)>3 else """
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{
 if(new URL(e.request.url).pathname.startsWith('/qa/'))
 e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));
});"""
status = dict(state='idle')
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        path = self.path.split('?')[0]
        if path.startswith(('/art/','/fonts/','/icons/')):
            self.directory=os.getcwd()
            return super().do_GET()
        if path.startswith('/online/'):
            self.directory=str(package)
            return super().do_GET()
        data = {'/qa/hm/hero':dict(character=dict(profile=dict(name='Fresh',level=4,faction='elf'))),
                '/qa/hm/status':status, '/qa/hm/history':dict(items=[],totals={}),
                '/api/v1/save':dict(account='a',save=dict(revision=396,profile=dict(name='Fresh',faction='elf',items=[])))}
        content,mime=json.dumps(data.get(path,{})),'application/json'
        if path=='/sw.js': content,mime=legacy,'text/javascript'
        elif path=='/': content,mime='<title>fixture</title>','text/html'
        self.send_response(200)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        try: self.wfile.write(content.encode())
        except BrokenPipeError: pass

server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:'+str(server.server_port)
arena=base+'/online/arena.html'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--disable-gpu'])
    p=browser.new_page()
    p.on('pageerror',lambda e: print('page error:',e))
    p.goto(base)
    p.evaluate("""async()=>{
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const c=await caches.open('wip-legacy');
      for(const path of ['hero','status','history'])
        await c.put('/qa/hm/'+path,new Response(JSON.stringify(path==='status'?{state:'idle'}:{character:null})));
    }""")
    p.goto(arena)
    cdp=p.context.new_cdp_session(p)
    cdp.send('Network.enable')

    package=new
    p.reload()
    expect(p.locator('#actions')).to_be_visible()
    expect(p.locator('#hero-summary')).to_contain_text('Fresh')
    assert p.evaluate("navigator.serviceWorker.controller.scriptURL.endsWith('/online/arena-sw.js')")
    assert p.evaluate("HMNetworkLobby.create().history().then(r=>r.items.length)") == 0
    f=dict(hp=11,max=15,level=1,charge=0,faction='human',counts={},equipment={},spells=[])
    view=dict(v=2,matchId='match',ruleId='hm-authoritative-qa-1',you='left',turn='left',revision=1,
              fighters=dict(left=f,right=f),board=dict(typ=[0,1]+[2]*34,val=[1]*36),deadlineMs=60000)
    status.update(state='matched',view=view,serverTimeMs=10000)
    p.goto(base+'/online/battle.html#hm-arena')
    expect(p.locator('#board .tile')).to_have_count(36)
    for width,height,faction in [(1920,1080,'human'),(1366,768,'dwarf'),(390,844,'elf'),(360,740,'lizard'),(740,360,'human')]:
        f['faction']=faction
        p.set_viewport_size(dict(width=width,height=height))
        p.reload()
        expect(p.locator('#spellbar [data-network]')).to_have_count(14)
        p.wait_for_timeout(350)
        print(width,faction,p.evaluate("""()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight,...['board','spellbar','status','turn-timer'].map(id=>{let r=document.getElementById(id).getBoundingClientRect();return [id,...[r.x,r.y,r.right,r.bottom].map(Math.round)]})]"""),flush=True)
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight")
        assert p.evaluate("Array.from(document.querySelectorAll('#spellbar [data-network]')).every(b=>b.title && b.offsetWidth && b.offsetHeight)")
        tile=p.locator('#board .tile').first
        tile.click(timeout=2500)
        expect(p.locator('#board .selected')).to_have_count(1)
        tile.click(timeout=2500)
        expect(p.locator('#board .selected')).to_have_count(0)
        if os.getenv('SHOTS'):p.screenshot(path=os.environ['SHOTS']+'/pvp-'+str(width)+'.png')
    p.evaluate("""()=>{window.pops=0;document.addEventListener('transitionstart',e=>{
     if(e.target.matches('.tile.pop .gem')&&e.propertyName==='opacity')window.pops++;
    })}""")
    moves=[dict(type=i,value=1,**{'from':i,'to':1-i}) for i in range(2)]
    events=[dict(kind='swap',side='left',moves=moves),
            dict(kind='wave',side='left',cells=[6,7,8],down=[dict(type=t,value=1,**{'from':i,'to':i+6}) for i,t in enumerate([1,0,2])],right=[])]
    view.update(revision=2,effects=dict(revision=2,events=events),board=dict(typ=[-1]*3+[2]*3+[1,0]+[2]*28,val=[0]*3+[1]*33))
    expect(p.locator('#board .tile')).to_have_count(33)
    p.wait_for_timeout(1550)
    assert p.evaluate('window.pops')==3,p.evaluate('window.pops')
    p.reload()
    expect(p.locator('#board .tile')).to_have_count(33)
    expect(p.locator('#board .pop')).to_have_count(0)
    for width,height,side,winner,label in [(1280,800,'left','left','Победа'),(390,844,'right','left','Поражение'),(360,740,'left','draw','Ничья')]:
        view.update(revision=5,you=side,result=dict(winner=winner),effects=dict(revision=5,events=events))
        status.update(state='finished')
        p.set_viewport_size(dict(width=width,height=height))
        if width!=1280: p.reload()
        for _ in range(2):
            result=p.locator('#arena-result')
            expect(result).to_contain_text(label)
            expect(result).to_be_in_viewport(ratio=1)
            expect(p.locator('#arena-return')).to_be_in_viewport()
            expect(p.locator('#turn-timer')).to_be_hidden()
            p.reload()
        print(width,label,'OK')
    expect(p.locator('#arena-return')).to_be_visible()
    p.locator('#arena-return').click(timeout=3000)
    expect(p).to_have_url(arena+'#return')
    browser.close()
