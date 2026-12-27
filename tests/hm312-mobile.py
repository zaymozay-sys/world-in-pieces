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
    Object.assign(d,{xp:300,wins:25,seenVersion:'3.1.2',tutorial:{done:true},spells:['heal','fire','lightning','temper']});
    console.log(JSON.stringify(d));
    ''', str(model)
]))
fixture = {'account': 'a', 'save': {'revision': 396, 'profile': save}}

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, value):
        data = json.dumps(value).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/api/v1/save':
            return self.reply(fixture)
        if path.startswith(('/api/', '/qa/')):
            return self.reply({})
        self.directory = str(dist if path.startswith('/online/') else project)
        return super().do_GET()

    def do_PUT(self):
        content = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        return self.reply({'account': 'a', 'revision': content['expected'] + 1})

server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(project)))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = 'http://127.0.0.1:' + str(server.server_port)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--disable-gpu'])
    for width, height in [(390, 844), (320, 568), (740, 360)]:
        page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True)
        page.goto(base + '/online/', wait_until='domcontentloaded')
        page.wait_for_function("typeof MAIN_BATTLE!=='undefined' && typeof MapView!=='undefined' && Profile.data.name==='Лесная лучница'")
        page.evaluate("""() => {
            if (Tutorial.active) Tutorial.finish(false);
            Screens.close();
            document.getElementById('splash')?.remove();
            MapView.startSpecial({id:'rat', tier:1, lvl:2});
        }""")
        expect(page.locator('#board .tile')).to_have_count(36)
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
    browser.close()
