"""Accelerated panel churn in Chromium. Does not simulate a full game session."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page=browser.new_page(viewport={'width':320,'height':568})
    page.add_script_tag(path='ops/hm005/words350.js')
    session=page.context.new_cdp_session(page)
    def measure():
        session.send('HeapProfiler.collectGarbage')
        return session.send('Runtime.getHeapUsage')['usedSize']
    def cycle(n):
        page.evaluate("""n=>{
         function add(p,t,s){const e=document.createElement(t);e.textContent=s||'';p.append(e);return e}
         function button(p,s,f){const b=add(p,'button',s);b.onclick=f;return b}
         for(let i=0;i<n;i++){
          HMWords.mount(document.body,add,button);
          const select=document.querySelector('select');
          select.selectedIndex=i%14;select.onchange();
          document.body.replaceChildren();
         }
        }""",n)
    cycle(200)
    initial=measure()
    cycle(5000)
    final=measure()
    assert final-initial<1500000,(initial,final)
    print('5000 message panels, JS heap bytes after GC',initial,final)
    browser.close()
