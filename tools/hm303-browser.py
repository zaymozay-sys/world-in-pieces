"""python tools/hm303-browser.py <005-package-dir> (Chromium + Playwright)"""
from playwright.sync_api import sync_playwright
import json,sys,pathlib,mimetypes,shutil
from urllib.parse import urlparse
root=pathlib.Path(sys.argv[1]).resolve()
save=None
def route(r):
 global save
 p=urlparse(r.request.url).path
 if p=='/api/v1/save':
  if r.request.method=='PUT':
   j=r.request.post_data_json
   assert j['account']=='test'
   if j['expected']!=(save or {}).get('revision',0):return r.fulfill(status=409)
   save=dict(revision=j['expected']+1,profile=j['profile'])
   return r.fulfill(json=dict(account='test',revision=save['revision']))
  return r.fulfill(json=dict(account='test',save=save))
 f=root/(p.strip('/')+('/index.html' if p.endswith('/') else ''))
 if f.is_file() and root in f.resolve().parents:return r.fulfill(path=f)
 return r.fulfill(status=404)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox'])
 errors=[]
 def start():
  page=b.new_page()
  page.route('**/*',route)
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.add_init_script("addEventListener('wip-game-ready',()=>window.started=true)")
  page.goto('https://wipgame.ru/online/')
  try:page.wait_for_function('window.started===true',timeout=6000)
  except:print(errors,page.locator('body').inner_text()[:200]);raise
  return page
 a=start()
 a.evaluate("Object.assign(Profile.data,{name:'Эльфи',gender:'f',faction:'elf',xp:208,wins:17,coins:333}); Profile.save()")
 a.wait_for_function("window.hmProgressStatus==='Прогресс сохранён'")
 assert save['profile']['wins']==17
 c=start()
 assert c.evaluate("Profile.data.xp")==208
 c.evaluate('Profile.data.wins++; Profile.data.xp+=20; Profile.save()')
 c.wait_for_function("window.hmProgressStatus==='Прогресс сохранён'")
 with a.expect_navigation(timeout=6000):a.evaluate("dispatchEvent(new Event('focus'))")
 a.wait_for_function('window.started===true')
 assert a.evaluate('[Profile.data.wins,Profile.data.xp,Profile.data.coins]')==[18,228,333]
 print('two contexts and focus OK',save['revision'])
 a.evaluate("""document.body.className='mode-map phone';document.body.innerHTML='<div id="map-card" class="map-card-wrap"><div class="map-card mcv-b"><div class="mc-art"><svg width="200" height="200"></svg></div><div class="mc-body"><b>Рамтур</b><div class="mc-ability"><img class="fam-ic"><span class="mc-ab-t">Возмездие. При получении урона возвращает часть полученного урона противнику. Способность действует несколько ходов подряд.</span></div><div class="chips">ХП 250 · ИИ 15</div><div class="mc-act"><button>В бой</button><button>Закрыть</button></div></div></div></div><div class="overlay battle-result"><div class="result-panel"><span class="result-loot-entry"><span class="result-loot-name">Свиток регенерации</span></span></div></div>'""")
 for w,h in [(320,568),(360,640),(390,844),(412,915),(768,1024),(1366,768)]:
  for x,y in [(w,h),(h,w)]:
   a.set_viewport_size(dict(width=x,height=y))
   sizes=a.evaluate("""()=>{document.body.classList.toggle('phone',innerWidth<=768||innerHeight<=520);const q=s=>document.querySelector(s),r=s=>q(s).getBoundingClientRect(),t=r('.mc-ab-t'),i=r('.fam-ic'),l=q('.result-loot-name'),m=q('.map-card');return [t.width,i.right<=t.left,m.scrollWidth-m.clientWidth,r('.map-card').top,l.scrollWidth-l.clientWidth,l.offsetHeight]}""")
   print(x,y,sizes)
   if x<=768 or y<=520:assert sizes[0]>150 and sizes[1] and sizes[2]<=1 and sizes[3]>=60,sizes
   assert sizes[4]<=1 and sizes[5]<36
 assert not errors,errors
 b.close()
