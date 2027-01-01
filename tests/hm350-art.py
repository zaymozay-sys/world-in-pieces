import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(sys.argv[1]).resolve()/'online'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
    page=browser.new_page(viewport={'width':1000,'height':800})
    page.set_content('<style>body{margin:0;background:#20150f}</style>'+(root/'crossroads350.svg').read_text())
    assert page.locator('g[id^=tile]').count()==80
    assert len(set(page.locator('g[id^=tile]').evaluate_all('nodes=>nodes.map(n=>n.innerHTML)')))==80
    if os.getenv('HM_ART_PREVIEW'):page.screenshot(path=os.getenv('HM_ART_PREVIEW'))
    page.goto('about:blank')
    page.add_script_tag(path='ops/hm005/words350.js')
    assert page.evaluate('new Set(HMWords.lines).size')==120
    browser.close()
print('PASS 80 tiles and 120 unique phrases')
