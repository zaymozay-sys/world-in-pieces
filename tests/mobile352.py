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
 for w,h in [(320,568),(390,844),(844,390),(740,360)]:
  p.set_viewport_size(dict(width=w,height=h))
  p.wait_for_timeout(350)
  for name,cmd in [('book',"Screens.open('best')"),('gear',"Inventory.open('left')")]:
   p.evaluate('Inventory.close();Screens.close();'+cmd)
   p.wait_for_timeout(1200)
   rows=p.evaluate("""()=>[...document.querySelectorAll('.beast-cover-copy h3,.doll-frame,.home-layout,.home-hero,.home-stats')].map(e=>[e.className,e.clientWidth,e.scrollWidth,e.clientHeight,getComputedStyle(e).lineHeight,e.dataset.itab])""")
   print(w,name,rows)
   assert rows and all(r[1]>0 and r[1]==r[2] for r in rows)
   if name=="book":assert rows[0][3]<=float(rows[0][4][:-2])+1
   else:assert rows[1][1]==rows[2][1] and len(rows)==4
   p.screenshot(animations='disabled',path='/tmp/'+name+str(w)+'.jpg')
 b.close()
