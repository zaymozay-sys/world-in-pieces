"""Test the packaged campaign UI with a local synthetic save. No live services."""
import json
import os
import subprocess
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

project = Path(__file__).resolve().parents[1]
dist = Path(sys.argv[1]).resolve()
model = dist / 'core/server/accounts/hm-hero-model.cjs'
save = json.loads(subprocess.check_output([
    'node', '-e', '''
    const model=require(process.argv[1]);
    const d=model.createHero({name:'Лесная лучница',gender:'f',faction:'elf'});
    Object.assign(d,{xp:300,wins:25,seenVersion:'3.4.2',tutorial:{done:true},spells:['heal','fire','lightning','temper']});
    console.log(JSON.stringify(d));
    ''', str(model)
]))
fixture = {'account': 'a', 'save': {'revision': 396, 'profile': save}}

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, value, status=200):
        data = json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/qa/hm/hero':
            return self.reply({'character': {'profile': {'name':'Лесная лучница','level':5,'faction':'elf'}}})
        if path == '/qa/hm/status':
            return self.reply(dict(self.server.match,maintenance=self.server.paused))
        if path == '/qa/hm/history':
            return self.reply({'items':[{'number':'000000012847','rating':{'elo':1016,'delta':16},'endedAt':1710000000000,'opponent':{'name':'Северный волк'},'result':'win','reason':'hp'}], 'totals':{'wins':1,'losses':0,'draws':0}})
        if path == '/api/v1/save':
            return self.reply(fixture)
        if path.startswith(('/api/', '/qa/')):
            return self.reply({})
        self.directory = str(dist if path.startswith('/online/') else project)
        return super().do_GET()

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if self.path == '/qa/hm/queue':
            if body.get('confirm') is True or body.get('publish') or body.get('pick'):
                self.server.match={'state':'queued','since':1700000000000}
            if body.get('ready'):
                assert self.server.match.get('offer') == body['ready']
                self.server.match['accepted']=True
            return self.reply(self.server.match)
        if self.path == '/qa/hm/leave':
            self.server.match={'state':'idle'}
            return self.reply(self.server.match)
        if body.get('social',{}).get('action') in ('replay','watch'):
            events=[{'kind':'start'},{'kind':'item','key':'scroll:1'},{'kind':'cast','spell':'heal'}]
            steps=[{'rev':i,'detail':{'side':'left','left':30+i,'right':30,'action':a,
                    'board':{'typ':[0,1,2,3]*9,'val':[1]*36}}} for i,a in enumerate(events)]
            steps[-1]['detail']['result']={'winner':'left','reason':'hp'}
            return self.reply({'public':True,'steps':steps})
        if body.get('social',{}).get('action') == 'broadcasts':
            return self.reply({'rooms':[{'token':'b'*32,'first':'Маг','second':'Воин'}]})
        if body.get('social',{}).get('action') == 'overview':
            return self.reply({'online':18,'elo':1016,'records':{'peak':1112,'streak':4,'best':22,'latest':{'id':'test1','elo':1016,'gain':22}},'waiting':1,'battles':3,'wins':5,'played':9,'hall':[{'name':'LongHero'*6,'level':10,'ticket':'a'*32,'meetings':3,'faction':'human'}]})
        if body.get('zone') == 'game':
            return self.reply({'pending':int(self.server.paused)})
        if body.get('social',{}).get('action') == 'leaders':
            return self.reply({'season':[{'name':'Лучница','place':1,'gain':40,'wins':3,'played':4}],'archive':[{'season':'2026-10','place':1,'name':'Чемпион','gain':56,'wins':4,'played':5}],'leaders':[{'name':'Лучница','played':2,'elo':1240,'wins':1,'me':True}]})
        if body.get('social',{}).get('action') == 'claim':
            assert body['social']['code']=='a'*16
            self.server.claims += 1
            if self.server.busy:
                return self.reply({'reason':'hero-busy'}, 409)
            return self.reply({'coins':self.server.gift})
        if self.path == '/qa/hm/hero' and 'social' in body:
            return self.reply({'gift':self.server.gift,'code':'b'*16,'friends':[{'name':'Я'*40,'state':'friend','online':True,'mood':2,'phrase':60,'code':'a'*16}]})
        return self.reply({})

    def do_PUT(self):
        content = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        fixture['save'] = {'revision':content['expected']+1, 'profile':content['profile']}
        return self.reply({'account': 'a', 'revision': content['expected'] + 1})

server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(project)))
server.match = {'state':'idle'}
server.paused = False
server.busy = False
server.gift = 10000
server.claims = 0
threading.Thread(target=server.serve_forever, daemon=True).start()
base = 'http://127.0.0.1:' + str(server.server_port)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--disable-gpu'])
    for width, height in [(390, 844), (320, 568), (740, 360)]:
        page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True, reduced_motion='reduce')
        fixture['save'] = {'revision':396,'profile':save}
        page.goto(base + '/online/', wait_until='domcontentloaded')
        page.wait_for_function("typeof MAIN_BATTLE!=='undefined' && typeof MapView!=='undefined' && Profile.data.name==='Лесная лучница'")
        page.evaluate("""() => {
            if (Tutorial.active) Tutorial.finish(false);
            Screens.close();
            document.getElementById('splash')?.remove();
            if (!Sound.muted) throw Error('New profile should start muted');
            if (!MapView.devBuilding('arena')) throw Error('Missing arena');
        }""")
        expect(page.locator('[data-arena=online]')).to_be_visible()
        assert page.evaluate("""() => {
            const close = document.querySelector('.modal header button.close[data-act="close"]');
            const gold = getComputedStyle(close).backgroundImage.includes('/art/ui/btn-close.webp');
            const seal = getComputedStyle(document.querySelector('#sky-x'),'::before').backgroundImage;
            const hero = document.querySelector('#pl image');
            return gold && seal.includes('/art/ui/card-seal.webp') &&
                !document.querySelector('#figure-rim,[filter*="figure-rim"]') &&
                hero && hero.style.filter.startsWith('drop-shadow');
        }""")
        expect(page.locator('[data-arena=invite]')).to_be_visible()
        expect(page.locator('[data-arena=history]')).to_be_visible()
        assert page.evaluate("""() => {
            const wallet = document.querySelector('.wallet-head .money');
            return wallet && getComputedStyle(wallet).flexWrap === 'nowrap'
                && !document.querySelector('#map-tools button')?.textContent.includes('Арена');
        }""")
        page.evaluate("""() => {
            Screens.close();
            MapView.startSpecial({id:'rat', tier:1, lvl:2});
        }""")
        expect(page.locator('#board .tile')).to_have_count(36)
        page.locator('#fighter-right .avatar').dispatch_event('click')
        dismiss = page.locator('.fi-pop .fi-close')
        assert dismiss.evaluate("b => getComputedStyle(b,'::before').backgroundImage.includes('/art/ui/card-seal.webp')")
        dismiss.click()
        expect(page.locator('.fi-pop')).to_have_count(0)
        magic = page.locator('#spellbar button.magic:visible')
        expect(magic).to_have_count(14)
        locked = page.locator('#spellbar button.magic.tide')
        expect(locked).to_have_attribute('aria-disabled', 'true')
        name = page.locator('#fighter-right > .name > .fname')
        expect(name).to_have_text('Крыса-падальщик')
        page.wait_for_function("""() => { const n = document.querySelector('#fighter-right > .name > .fname');
          return n && n.scrollWidth <= n.clientWidth + 2 && n.scrollHeight <= n.clientHeight + 2; }
        """, timeout=3500)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (width, height, 'horizontal overflow')
        # A monster can move first. Compare counters only on a settled player turn.
        page.wait_for_function("MAIN_BATTLE.turnSide === 'left' && !MAIN_BATTLE.busy && !MAIN_BATTLE.over")
        before = page.locator('#moves').inner_text()
        locked.tap(force=True)
        dialog = page.locator('#campaign-spell-description')
        expect(dialog).to_be_visible()
        expect(dialog).to_contain_text('Прилив')
        expect(dialog).to_contain_text('откроется')
        assert page.locator('#moves').inner_text() == before
        dialog.get_by_role('button', name='Закрыть').click()
        expect(dialog).to_have_count(0)
        print(f'{width}x{height}: all spells, locked tooltip, full rat name, no horizontal overflow', flush=True)
        page.close()
    fixture['save'] = {'revision':396,'profile':save}
    server.paused = True
    page = browser.new_page(viewport={'width':360,'height':740}, has_touch=True)
    page.add_init_script("localStorage.setItem('wip-text','large');localStorage.setItem('gem-muted','0')")
    page.goto(base+'/online/')
    page.wait_for_function("window.hmCanLeave?.() && typeof MapView !== 'undefined' && MapView.map")
    page.evaluate("""() => {
        document.getElementById('splash')?.remove();
        Screens.close();
        if(Sound.muted || !document.documentElement.classList.contains('text-large')) throw Error('Preference lost');
    }""")
    writes = page.evaluate('''async () => {
        const svg=document.getElementById('map-svg'),world=document.getElementById('map-world');
        const capture=svg.setPointerCapture,write=world.setAttribute;
        let count=0;
        svg.setPointerCapture=()=>{};
        world.setAttribute=function(k,v){if(k==='transform')count++;return write.call(this,k,v)};
        const send=(type,x)=>svg.dispatchEvent(new PointerEvent(type,{pointerId:123,pointerType:'touch',clientX:x,clientY:210}));
        try {
          send('pointerdown',100);
          for(let x=110;x<150;x++)send('pointermove',x);
          const immediate=count;
          await new Promise(requestAnimationFrame);
          const frame=count;
          send('pointermove',160);send('pointerup',160);
          return [immediate,frame,count];
        } finally {svg.setPointerCapture=capture;world.setAttribute=write;}
    }''')
    assert writes==[0,1,2],writes
    print('40 pan events: one camera write per frame, final position flushed',flush=True)
    startup_close = page.locator(".modal-back:visible header button.close").first
    page.add_locator_handler(startup_close, lambda button: button.click(), times=1)
    page.locator('#m-more').click()
    expect(page.locator('#arena-notice')).to_be_visible()
    page.locator('.mm-head.g-character').click()
    page.locator('[data-mdo=heart]').click(timeout=5000)
    expect(page.locator('#hm-heart')).to_be_visible()
    page.locator('#hm-heart').get_by_text('Примерочная',exact=True).click()
    page.evaluate("Promise.all([...document.querySelectorAll('#hm-heart img')].map(x=>x.decode()))")
    page.locator('#hm-heart header button').click()
    page.locator('#m-more').click()
    page.locator('#mm-online').click()
    page.locator('[data-mdo=find-arena]').click()
    expect(page.locator('.coach-ring')).to_have_count(1)
    page.locator('#m-more').click()
    page.locator('#mm-account').click()
    expect(page.locator('#hm-account-button')).to_be_visible()
    page.set_viewport_size({'width':360,'height':335})
    expect(page.locator('#mm-sync')).to_be_visible()
    page.remove_locator_handler(startup_close)
    page.keyboard.press('Escape')
    page.set_viewport_size({'width':360,'height':740})
    page.evaluate("""() => {
        Profile.data.wins=0;
        MapView.devBuilding('arena');
    }""")
    expect(page.locator('[data-arena=online]')).to_be_visible()
    expect(page.locator('[data-arena=duel-find],[data-arena=run-start],[data-arena=challenge],[data-tab=shadows]')).to_have_count(0)
    page.wait_for_function('window.hmCanLeave()')
    page.locator('[data-arena=history]').click()
    expect(page.locator('#results')).to_contain_text('Побед: 1')
    expect(page.locator('#results')).to_contain_text('000000012847')
    page.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}})")
    page.locator('#results button').first.click()
    expect(page.locator('#results')).to_contain_text('1016 (+16)')
    assert page.evaluate('window.copied') == '000000012847'
    expect(page.locator('#hm-break')).to_be_visible()
    expect(page.locator('#queue')).to_be_disabled()
    page.set_viewport_size({'width':320,'height':568})
    page.locator('#results button').nth(1).click()
    expect(page.locator('.hm-film .tiles span')).to_have_count(36)
    assert page.locator('.hm-film').evaluate('n=>n.scrollWidth<=n.clientWidth')
    page.locator('.hm-film select').select_option('4')
    page.locator('[aria-label="Следующий шаг"]').click()
    expect(page.locator('.hm-film .event')).to_contain_text('Свиток')
    page.locator('[aria-label="Предыдущий шаг"]').click()
    page.locator('.hm-film').get_by_text('Пуск',exact=True).click()
    expect(page.locator('.hm-film .event')).to_contain_text('Целебный дождь')
    page.locator('#film-note button').click()
    assert page.evaluate('window.copied').endswith('#replay=000000012847')
    page.locator('#film-live').click()
    page.locator('#film-list button').click()
    expect(page.locator('#film-note')).to_contain_text('Бой завершён')
    page.locator('#chronicle > summary').click()
    expect(page.locator('.promotion')).to_contain_text('Новая лига')
    expect(page.locator('.records')).to_contain_text('1112')
    expect(page.locator('.fighter progress')).to_have_attribute('value','16')
    page.locator('#leaders > summary').click()
    page.locator('#season summary').click()
    expect(page.locator('#monthly')).to_contain_text('+40 за месяц')
    page.locator('#past-seasons summary').click()
    expect(page.locator('#podiums')).to_contain_text('2026-10')
    expect(page.locator('#ranking .gold')).to_have_count(1)
    expect(page.locator('#ranking')).to_contain_text('1240 · Ветеран')
    page.locator('#friends > summary').click()
    expect(page.locator('#my-code')).to_have_text('b'*16)
    expect(page.locator('#friend-summary')).to_contain_text('1 из 1')
    expect(page.locator('#contacts')).to_contain_text('Исследую мир · «Отличная команда!»')
    challenge = page.get_by_role('button',name='Вызвать на бой')
    expect(challenge).to_be_disabled()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    server.paused = False
    expect(page.locator('#queue')).to_be_enabled(timeout=9000)
    expect(page.locator('#hm-break')).to_be_hidden()
    page.locator('#friend-refresh').click()
    expect(challenge).to_be_enabled()
    expect(page.locator('#overview')).to_contain_text('В сети: 18')
    expect(page.locator('#overview')).to_contain_text('Воин · 1016')
    page.locator('#hall summary').click()
    expect(page.locator('#hall-list')).to_contain_text('Встреч: 3')
    for w,h in [(320,568),(360,335),(412,915),(844,390),(768,1024)]:
        page.set_viewport_size({'width':w,'height':h})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(w,h)
    page.set_viewport_size({'width':320,'height':568})
    page.locator('#hall-list button').click()
    expect(page.locator('#map-search')).to_be_visible()
    page.locator('#leave').click()
    expect(page.locator('#queue')).to_be_visible()
    page.locator('#publish').click()
    expect(page.locator('#map-search')).to_be_visible()
    page.locator('#leave').click()
    expect(page.locator('#queue')).to_be_visible()
    page.locator('#contacts summary').click()
    expect(page.locator('#contacts details')).to_contain_text('Код:')
    page.locator('#queue').click()
    page.locator('#map-search').click()
    expect(page.locator('#arena-map-search')).to_be_visible(timeout=15000)
    expect(page.locator('#arena-map-search')).to_contain_text('Обзор карты',timeout=30000)
    assert page.evaluate('window.hmMapSearch')
    page.get_by_role('button',name='Отменить поиск').click()
    expect(page.locator('#arena-map-search')).to_have_count(0,timeout=9000)
    assert server.match['state']=='idle'
    page.goto(base+'/online/arena.html')
    page.locator('#queue').click()
    page.locator('#map-search').click()
    expect(page.locator('#arena-map-search')).to_contain_text('Обзор карты',timeout=30000)
    server.match.update(offer='d'*32,expiresAt=2000000000000)
    page.wait_for_url('**/online/arena.html',timeout=30000)
    page.locator('#ready').click()
    expect(page.locator('#offer-label')).to_contain_text('Ожидаем подтверждения')
    page.locator('#leave').click()
    expect(page.locator('#queue')).to_be_visible()
    print('Map search, cancel, return, ready and friends OK',flush=True)
    server.claims = 0
    page.goto(base+'/online/arena.html?test=1#ref='+'a'*16)
    expect(page.locator('#friend-note')).to_contain_text('Вы получили 1 золотой')
    page.locator('#friend-refresh').click()
    assert server.claims == 1
    # A battle started in a second tab after the lobby loaded. Keep the link for a retry.
    server.busy = True
    server.gift = 25
    page.goto(base+'/online/arena.html?test=2#ref='+'a'*16)
    expect(page.locator('#friend-note')).to_contain_text('Приглашение сохранено')
    assert page.evaluate("sessionStorage.getItem('hm-referral')") == 'a'*16
    server.busy = False
    page.locator('#gift').click()
    expect(page.locator('#friend-note')).to_contain_text('Зачислено медных монет — 25')
    assert page.evaluate("sessionStorage.getItem('hm-referral')") is None
    assert server.claims == 3
    print('Arena building, history, maintenance, referral retry and recovery OK')
    # Seed a journal before boot. Intercept only synthetic save traffic in this context.
    for scenario in ['rejected', 'accepted']:
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
        page = ctx.new_page()
        page.goto(base + '/qa/hm/status')
        local = {**save, 'coins': 61}
        page.evaluate("""profile => {
            const key = 'hm-cloud-v1:a:test', account = 'a', version = 396;
            const requestBody = JSON.stringify({account,version,data:profile});
            localStorage.setItem(key,JSON.stringify({account,version,requestBody,pending:null}));
            sessionStorage.setItem('hm-online-journal:a',key);
        }""", local)
        counts = {'put':0, 'get':0}
        remote = {'account':'a','save':{'revision':396,'profile':save}}

        def intercept(route):
            if route.request.method == 'PUT':
                body = route.request.post_data_json
                if body['expected'] == 396 and body['profile'] == local:
                    counts['put'] += 1
                    if scenario == 'rejected':
                        return route.fulfill(status=422, json={})
                remote['save'] = {'revision':body['expected']+1,'profile':body['profile']}
                return route.fulfill(json={'account':'a','revision':remote['save']['revision']})
            counts['get'] += 1
            if scenario == 'accepted' and counts['get'] == 2:
                return route.fulfill(status=503, json={})
            return route.fulfill(json=remote)

        page.route('**/api/v1/save', intercept)
        page.goto(base + '/online/', wait_until='domcontentloaded')
        if scenario == 'rejected':
            dialog = page.locator('dialog[open]')
            expect(dialog).to_contain_text('Локальная копия сохранена отдельно')
            with page.expect_download() as download:
                dialog.get_by_text('Скачать локальную копию').tap()
            backup = json.loads(download.value.path().read_text())
            assert json.loads(backup['requestBody'])['data'] == local
            with page.expect_navigation(wait_until='domcontentloaded'):
                dialog.get_by_text('Загрузить с сервера').tap()
            assert page.evaluate("Object.keys(localStorage).some(k=>k.startsWith('hm-rejected:'))")
        page.wait_for_function("typeof Profile !== 'undefined' && Profile.data?.name==='Лесная лучница'")
        assert counts['put'] == 1
        assert counts['get'] >= (3 if scenario == 'accepted' else 2)
        assert page.evaluate("Profile.data.coins") == (local if scenario == 'accepted' else save)['coins']
        assert page.evaluate("!localStorage.getItem('hm-cloud-v1:a:test')")
        ctx.close()
        print('Campaign recovery OK', scenario, counts)
    browser.close()
