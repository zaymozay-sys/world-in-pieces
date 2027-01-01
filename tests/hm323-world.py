"""Two independent mobile contexts, shared synthetic presence and real campaign scripts."""
import json, os, subprocess, sys, threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
dist=Path(sys.argv[1]).resolve()
class Static(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        if self.path.startswith('/online/'):self.directory=str(dist)
        super().do_GET()
srv=ThreadingHTTPServer(('127.0.0.1',0),Static)
threading.Thread(target=srv.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(srv.server_port)+'/online/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--disable-gpu'])
    desktop=os.getenv('WORLD_DESKTOP')=='1'
    peers,requests,errors={},[],[]
    friend_goal=None
    def client(i):
        name=['Северный волк','Лесная лучница'][i]
        hero=json.loads(subprocess.check_output(['node','-e',"""const d=require(process.argv[1]).createHero({name:process.argv[2],gender:'f',faction:'elf'});
        Object.assign(d,{xp:300,wins:25,seenVersion:'3.4.2',tutorial:{done:true}});console.log(JSON.stringify(d))""",str(dist/'core/server/accounts/hm-hero-model.cjs'),name]))
        account={'account':str(i),'save':{'revision':10,'profile':hero}}
        def mock(route):
            req=route.request
            body=req.post_data_json if req.post_data else {}
            if req.url.endswith('/save'):
                if req.method=='PUT':
                    account['save']={'revision':body['expected']+1,'profile':body['profile']}
                    return route.fulfill(json={'account':str(i),'revision':body['expected']+1})
                return route.fulfill(json=account)
            if body.get('social'):requests.append(body['social'])
            if body.get('social',{}).get('action')=='world-inspect':
                stats=dict(level=5,max=175,power=12,defense=7,initiative=8,block=5,ricochet=4,fury=0,cunning=0,venom=0)
                return route.fulfill(json=dict(comparison={'self':stats,'other':dict(stats,power=9)},gear=[],medals=7,history=[dict(number='12345',outcome='win')]))
            if body.get('zone')=='game':
                state=account['save']['profile'].get('map') or {}
                key='map:'+str(state.get('seed'))+':8:0'
                if body.get('visible') and state.get('pos') is not None:
                    peers[i]=dict(pos=state['pos'],profile=dict(name=name,level=5,gender='m' if i else 'f',faction='human',winter=True),token=str(i)*16,played=7,wins=4,elo=1090)
                else:peers.pop(i,None)
                others=[p for k,p in peers.items() if k!=i]
                if i==1 and friend_goal is not None and others:
                    others=[dict(others[0],pos=friend_goal,link='friend',invited_route=any(r.get('action')=='world-coming' for r in requests),invitation='d'*16)]
                return route.fulfill(json={'area':key,'people':others,'others':len(others)})
            return route.fulfill(json={'state':'idle','character':{'profile':hero},'friends':[]})
        p=browser.new_page(viewport=({'width':1440,'height':900} if desktop else {'width':360,'height':740}),has_touch=not desktop,service_workers='block')
        p.on('pageerror',lambda e:errors.append(str(e)))
        for mask in ['**/qa/**','**/api/**']:p.route(mask,mock)
        p.goto(url,wait_until='domcontentloaded')
        p.wait_for_function("window.hmCanLeave?.() && typeof MapView!=='undefined' && MapView.map",timeout=60000)
        p.evaluate("document.getElementById('splash')?.remove();Screens.close()")
        return p
    a,b=client(0),client(1)
    for p in [a,b]:
        expect(p.locator('.world-traveller')).to_have_count(1,timeout=18000)
    for page,offset in [(a,'-44'),(b,'0')]:
        sprite=page.locator('.world-traveller image[href="/online/knights349.webp"]')
        expect(sprite).to_have_attribute('x',offset)
    expect(a.locator('#hm-switch-account')).to_have_count(1)
    b.wait_for_function("window.hmCanLeave?.()")
    b.evaluate("""async()=>{
       const normal=window.fetch;
       window.fetch=async(...args)=>{
         const response=await normal(...args);
         if(!String(args[0]).endsWith('/save'))return response;
         const account=await response.json(); account.save.revision++;
         return Response.json(account);
       };
       try{await window.hmVerifyExit();throw Error('stale exit allowed')}
       catch(e){if(!e.message.includes('Версия героя'))throw e}
       finally{window.fetch=normal}
       await window.hmVerifyExit();
    }""")
    b.evaluate("window.dispatchEvent(new Event('focus'))")
    old=a.locator('.world-traveller').get_attribute('style')
    b.evaluate("""()=>{const m=MapView.map,j=MapView.state.pos;
        const cell=m.cells.findIndex((c,i)=>HexMap.dist(m.cells[j],c)===1&&HexMap.passable(m,i)&&MapView.known(i));
        if(cell<0)throw Error('No step');MapView.walkTo(cell)}""")
    a.wait_for_function("s=>document.querySelector('.world-traveller')?.getAttribute('style')!==s",arg=old,timeout=18000)
    expect(a.locator('.world-traveller')).to_have_count(1)
    a.add_locator_handler(a.locator('.modal-back:visible header button.close').first,lambda button:button.click(),times=1)
    a.wait_for_timeout(1000)
    a.evaluate("Screens.close()")
    rect=a.locator('.world-traveller').bounding_box()
    tap=a.mouse.click if desktop else a.touchscreen.tap
    tap(rect['x']+rect['width']/2,rect['y']+rect['height']/2)
    expect(a.locator('#world-profile')).to_be_visible()
    expect(a.locator('#world-profile img[src="/online/knights349.webp"]').first).to_be_visible()
    a.wait_for_timeout(400)
    assert not any(r['action'].startswith('world-') for r in requests),requests
    if not desktop:
        dial=a.locator('.hm350-dial')
        a.get_by_text('Быстрые действия',exact=True).click()
        for width,height in [(320,568),(568,320),(360,740),(844,390),(390,844)]:
            a.set_viewport_size(dict(width=width,height=height))
            a.wait_for_timeout(200)
            assert dial.evaluate("""d=>{
                const buttons=[...d.children].map(b=>b.getBoundingClientRect());
                return buttons.length===7 && buttons.every(a=>a.width>=44&&a.height>=44&&a.left>=0&&a.right<=innerWidth+1&&
                  buttons.every(b=>a===b||a.bottom<=b.top||a.top>=b.bottom||a.right<=b.left||a.left>=b.right))
            }"""),(width,height)
            if os.getenv('HM_CARD_SHOTS'):dial.screenshot(path=str(Path(os.environ['HM_CARD_SHOTS'])/f'dial-{width}.png'))
        dial.get_by_text('Поединок',exact=True).click()
        assert not any(r['action']=='world-duel' for r in requests)
        a.set_viewport_size(dict(width=360,height=740))
    before=a.evaluate("MapView.state.pos")
    a.get_by_text('Показать на карте',exact=True).click()
    expect(a.locator('#world-profile')).not_to_be_visible()
    assert a.evaluate("MapView.state.pos")==before
    a.locator('#m-more').click()
    a.locator('#mm-online').click()
    a.locator('#world-switch').click()
    expect(a.locator('.world-traveller')).to_have_count(0)
    a.locator('#world-switch').click()
    expect(a.locator('.world-traveller')).to_have_count(1,timeout=12000)
    a.locator('#world-nearby').click()
    panel=a.locator('#world-profile')
    expect(panel.locator('#world-count')).to_contain_text('На открытых клетках: 1')
    if os.getenv('HM_STRESS'):
        session=a.context.new_cdp_session(a)
        def measure():
            session.send('HeapProfiler.collectGarbage')
            return session.send('Runtime.getHeapUsage')['usedSize'],session.send('Memory.getDOMCounters')['nodes']
        for batch in range(21):
            expect(a.locator('.world-traveller')).to_have_count(1,timeout=18000)
            a.evaluate("document.querySelector('#world-nearby').click()")
            a.evaluate('''()=>{
             for(let i=0;i<5;i++){
              document.querySelector('#world-profile .meet-entry').click();
              document.querySelector('.hm350-shortcuts summary').click();
              document.querySelector('#world-nearby').click();
             }
            }''')
            a.wait_for_timeout(400)
            if batch==0:base=measure()
        end=measure()
        print('105 full profiles and player lists',base,end,flush=True)
        assert end[0]-base[0]<8000000 and end[1]-base[1]<1500
    panel.get_by_text('Отображение и видимость',exact=True).click()
    for side in ['Обычное','Левая рука','Правая рука']:
        panel.get_by_text('Управление · '+side,exact=True).click()
        if side!='Правая рука':
            assert a.locator('#hm350-near').evaluate('b=>b.offsetHeight>=44 && b.getBoundingClientRect().right<=innerWidth+1')
    panel.get_by_text('Отображение и видимость',exact=True).click()
    panel.get_by_text('Слова героев',exact=True).click()
    sayings=panel.locator('[aria-label="Раздел фраз"]')
    expect(sayings.locator('option')).to_have_count(14)
    panel.get_by_text('Приветствую тебя, путник!',exact=True).click()
    expect(panel).to_contain_text('Вы · Приветствую')
    assert {'action':'say','code':1} in requests
    panel.get_by_text('Слова героев',exact=True).click()
    panel.get_by_text('Эмоция для всех на карте').click()
    expect(panel.locator('.meet-grid button')).to_have_count(24)
    panel.locator('.meet-grid button').first.click()
    expect(panel).to_contain_text('Вы: Привет!')
    if not desktop:
        a.set_viewport_size({'width':740,'height':360})
        assert panel.evaluate('p=>p.scrollWidth<=p.clientWidth && p.offsetHeight<=innerHeight')
        a.set_viewport_size({'width':360,'height':740})
    panel.get_by_text('Эмоция для всех на карте').click()
    panel.get_by_text('Мой статус и сигналы',exact=True).click()
    expect(panel.locator('[aria-label="Сигнал друзьям"] option')).to_have_count(91)
    expect(panel.locator('[aria-label="Сигнал друзьям"] option[value="79"]')).to_have_text('Приветствую')
    panel.locator('.meet-signs button').first.click()
    expect(panel.locator('details').filter(has_text='Мой статус и сигналы').locator('[role=status]')).to_contain_text('Привет!')
    assert {'action':'signal','code':1} in requests
    panel.locator('[aria-label="Сигнал друзьям"]').select_option('60')
    panel.get_by_text('Обновить сигнал').click()
    expect(panel.locator('details').filter(has_text='Мой статус и сигналы').locator('[role=status]')).to_contain_text('Отличная команда!')
    assert {'action':'signal','code':60} in requests
    panel.get_by_text('Лесная лучница',exact=False).click()
    expect(panel).to_contain_text('1090')
    assert a.evaluate("document.querySelector('#world-profile').scrollWidth<=innerWidth")
    inspect=panel.get_by_text('Сравнить героев · вещи и бои',exact=True)
    inspect.click()
    expect(panel.locator('.meet-report')).to_contain_text('12345')
    expect(panel.locator('.meet-compare .meet-higher')).to_have_text('12')
    expect(panel.locator('.meet-compare tbody tr')).to_have_count(10)
    assert panel.evaluate('p=>p.scrollWidth<=p.clientWidth+1')
    if os.getenv('HM_CARD_SHOTS'):
        panel.locator('.meet-compare').scroll_into_view_if_needed()
        a.screenshot(path=str(Path(os.environ['HM_CARD_SHOTS'])/'comparison.jpg'))
    inspect.click()
    expect(panel.locator('.meet-report')).not_to_be_visible()
    panel.get_by_text('Добавить в друзья').click()
    expect(panel).to_contain_text('Заявка отправлена')
    b.evaluate("Screens.close()")
    b.wait_for_function("window.hmCanLeave?.() && !window.hmMapWalking()")
    friend_goal=b.evaluate("""()=>{
        const m=MapView.map,start=MapView.state.pos;
        return m.cells.findIndex((c,i)=>MapView.known(i)&&HexMap.dist(m.cells[start],c)===2
          && HexMap.passable(m,i)&&HexMap.findPath(m,start,i,MapView.known,j=>!MapView.known(j))?.length===2)
    }""")
    assert friend_goal>=0
    expect(b.locator('.world-friend')).to_have_count(1,timeout=18000)
    b.locator('#m-more').click()
    b.locator('#mm-online').click()
    b.locator('#world-nearby').click()
    b.locator('#world-profile').get_by_text('Северный волк',exact=False).click()
    if not desktop:
        card=b.locator('#world-profile')
        expect(card.locator('.meeting-reply')).to_be_visible()
        for w,h in [(320,568),(568,320),(390,844),(844,390)]:
            b.set_viewport_size(dict(width=w,height=h))
            b.wait_for_timeout(200)
            assert card.evaluate('''p=>{
              const r=p.getBoundingClientRect();
              const controls=Array.from(p.querySelectorAll('.meet-actions button,.meeting-reply button,.world-close'),e=>e.getBoundingClientRect());
              return r.x>=0 && r.right<=innerWidth+1 && r.y>=0 && r.bottom<=innerHeight+1 &&
                p.scrollWidth<=p.clientWidth+1 && controls.every(a=>a.height>=44 && a.width>=44 &&
                  controls.every(b=>a===b || a.bottom<=b.top || b.bottom<=a.top || a.right<=b.left || b.right<=a.left));
            }'''),(w,h)
            if os.getenv('HM_CARD_SHOTS'):
                b.screenshot(path=str(Path(os.environ['HM_CARD_SHOTS'])/f'card-{w}.jpg'))
        b.set_viewport_size(dict(width=360,height=740))
    original=b.evaluate('MapView.state.pos')
    b.get_by_role('button',name='Уже иду',exact=True).click()
    expect(b.locator('#world-profile')).to_contain_text('Ответ отправлен')
    assert b.evaluate('MapView.state.pos')==original
    assert {'action':'world-coming','code':'d'*16} in requests
    b.get_by_text('Следовать за другом',exact=True).click()
    b.wait_for_function("i=>!window.hmMapWalking()&&HexMap.dist(MapView.map.cells[MapView.state.pos],MapView.map.cells[i])===1",arg=friend_goal,timeout=12000)
    b.evaluate("window.dispatchEvent(new Event('hm-manual-route'))")
    panel.get_by_text('Вызвать на Арену',exact=False).click()
    a.wait_for_url('**/online/arena.html*',timeout=15000)
    assert [r['action'] for r in requests if r['action'].startswith('world-')]==['world-inspect','world-request','world-coming','world-duel'],requests
    assert not errors, errors
    print('PASS two', 'desktop' if desktop else 'mobile', 'contexts, movement, visibility, profile, request, challenge, Arena')
    browser.close()
