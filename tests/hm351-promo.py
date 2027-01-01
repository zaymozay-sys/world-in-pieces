import sys,os,threading,json
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
events=[]
class Handler(SimpleHTTPRequestHandler):
 def __init__(self,*args,**kwargs):super().__init__(*args,directory=sys.argv[1],**kwargs)
 def log_message(self,*args):pass
 def do_POST(self):
  assert self.path=='/qa/hm/hero'
  events.append(json.loads(self.rfile.read(int(self.headers['Content-Length'])))['promo351'])
  self.send_response(200);self.end_headers()
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 page=b.new_page(has_touch=True,reduced_motion='reduce')
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:%s/online/promo351.html'%server.server_port)
 assert page.locator('#music').get_attribute('aria-pressed')=='false'
 page.locator('#music').click()
 page.wait_for_selector('#music[aria-pressed=true]')
 page.locator('#music').click()
 for w,h in [(320,568),(390,844),(844,390),(568,320),(1440,900)]:
  page.set_viewport_size(dict(width=w,height=h))
  page.wait_for_function('document.querySelector("#sky img")?.naturalWidth>0')
  if os.getenv('SHOTS'):page.screenshot(path=os.environ['SHOTS']+'/promo'+str(w)+'.jpg')
  for i in range(9):
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(w,h,i)
   page.locator('#next').click()
  page.locator('#try').click()
  page.locator('#board button').nth(0).click()
  page.locator('#board button').nth(1).click()
  assert page.locator('progress').evaluate('p=>p.value')==3
  for _ in range(3):
   for j in [1,5]:page.locator('#board button').nth(j).click()
  assert page.locator('progress').evaluate('p=>p.value')==0
  page.locator('#close').click()
 assert set(range(10))|{11,12}<=set(events),events
 assert not errors,errors
 assert page.locator('#play').evaluate('e=>new URL(e.href).pathname')=='/online/'
 b.close()
print('PASS scenes, music, trial, navigation and events on five screens')
