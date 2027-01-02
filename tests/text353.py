import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 p=b.new_page(locale='ru-RU',has_touch=True)
 p.on('pageerror',lambda e:print(e))
 p.route('https://**',lambda r:r.abort())
 p.goto(os.getenv('WIP_URL','http://127.0.0.1:8782/index.html')+'?layout=1#dev-map-village',wait_until='domcontentloaded')
 p.wait_for_function("typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map")
 p.evaluate("Screens.close();document.querySelector('#splash')?.remove()")
 p.evaluate("""()=>{Screens.open('wiki');const a=document.querySelector('[data-wart]');a.dataset.wart='magic';a.click()}""")
 for w,h in [(320,568),(390,844),(844,390),(1366,768)]:
  p.set_viewport_size(dict(width=w,height=h))
  p.wait_for_timeout(400)
  t=p.locator('.wk-diagram-equation .wk-diagram-tile').first
  t.wait_for(timeout=5000)
  print(w,t.inner_text(),t.evaluate("e=>[e.clientWidth,e.scrollWidth,getComputedStyle(e).overflowWrap]"))
  assert t.evaluate("""e=>{let b=e.querySelector('b'),r=document.createRange();r.setStart(b.firstChild,0);r.setEnd(b.firstChild,8);return r.getClientRects().length===1 && e.scrollWidth<=e.clientWidth}""")
  p.evaluate("ResInfo.open('honey',1)")
  assert 'Эликсир жизни' in p.locator('.resource-use').inner_text()
  assert p.locator('.res-card').evaluate('e=>e.scrollWidth<=e.clientWidth')
  if w==390:p.screenshot(path='/workspace/honey353.jpg',animations='disabled')
  p.locator('[data-rc]').click()
 b.close()
