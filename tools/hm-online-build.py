"""Build a separate staging client. Use the active artwork at the same origin."""
import json,pathlib,re,sys,subprocess,concurrent.futures
root=pathlib.Path(sys.argv[1])
sha=sys.argv[2]
assert re.fullmatch('[a-f0-9]{40}',sha)
root.mkdir(parents=True,exist_ok=False)
def source(path):
    assert re.fullmatch(r'[a-zA-Z0-9_./-]+',path) and '..' not in path
    return subprocess.check_output(['curl','--retry','2','--max-time','45','-fsSL','https://raw.githubusercontent.com/zaymozay-sys/world-in-pieces/'+sha+'/'+path]).decode()
html=source('index.html')
scripts=[p for p in re.findall(r'<script src="(js/[^"?]+)',html) if p not in {'js/en.js','js/devjump.js','js/update.js','js/boot.js','js/telemetry.js','js/hm-account-client.js','js/hm-online-account.js'}]
styles=re.findall(r'href="(css/[^"?]+)',html)
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
    files=dict(zip(scripts+styles,list(ex.map(source,scripts+styles))))
assert 'js/hm-network-battle.js' in scripts
# Disable developer advantages in the online bundles only.
assert files['js/balance.js'].count('unlockAll: true') == 1
files['js/balance.js']=files['js/balance.js'].replace('unlockAll: true','unlockAll: false')
for p in scripts:
    files[p]=files[p].replace('Profile.data.testAllSpells = enabled','Profile.data.testAllSpells = false').replace('Profile.data.testX10 = enabled','Profile.data.testX10 = false')
    # Replace the whole expression. Replacing its suffix leaves invalid JavaScript (Profile.1).
    files[p]=re.sub(r'\b(?:Profile\.)?data\.testX10 \? 10 : 1', '1', files[p])
    files[p]=files[p].replace('!ordinary || data.testX10','!ordinary')
for path in styles:
    target=root/path
    target.parent.mkdir(exist_ok=True)
    target.write_text(files[path].replace('../art/','/art/').replace('../fonts/','/fonts/'))
html=re.sub(r'<script[^>]*>.*?</script>','',html,flags=re.S)
html=html.replace('<head>','<head><base href="/">').replace('href="css/','href="/online/css/')
html=html.replace('</body>','<script src="/online/battle.js"></script></body>')
(root/'battle.html').write_text(html)
# Keep legacy storage detached on this page only. Never boot the offline map.
src=';\n'.join(files[p] for p in scripts)
src=src.replace('/network-lobby.html#return','/online/arena.html#return')
code="""(function(localStorage){
"""+src+"""
;startHMArena();
})({getItem(){return null},setItem(){},removeItem(){}});
"""
(root/'battle.js').write_text(code)
lobby=source('network-lobby.html').replace('/#hm-arena','/online/battle.html#hm-arena').replace('/js/hm-network-','/online/hm-network-').replace('/js/hm-account-client.js','/online/hm-account-client.js')
(root/'arena.html').write_text(lobby)
(root/'index.html').write_text(html.replace('/online/battle.js','/online/campaign.js'))
(root/'campaign.js').write_text(source('js/hm-campaign.js'))
inv=files['js/inventory.js'].replace('const Profile = (() => {','const Profile = (() => { const localStorage=window.HMCampaignStorage;').replace('window.WipCloud?.capture', 'void').replace('importSave(json, requireBackup = false) {','importSave(json, requireBackup = false) {return false;').replace('reset() {','reset() {return false;')
# Online saves must fail closed, not replace a damaged server profile with fresh().
for old,new in [
    ("} catch (e) { loadFailed = raw !== null; }", "} catch (e) { if (raw !== null) throw e; loadFailed = false; }"),
    ("  try { settle(); }", "  if (loadFailed) throw Error('Invalid server profile');\n  try { settle(); }"),
    ("catch (e) { data = fresh(); settle(); lastFixes =", "catch (e) { if (raw !== null) throw e; data = fresh(); settle(); lastFixes ="),
]:
    assert inv.count(old)==1, old
    inv=inv.replace(old,new)
# Offline storage changes must not invalidate the independent online profile.
offline_listener="window.addEventListener('storage', (ev) => { if (ev.key === KEY || ev.key === null) markStale(); });"
assert inv.count(offline_listener)==1
inv=inv.replace(offline_listener,'void 0;')
assert 'const localStorage=window.HMCampaignStorage' in inv
boot=source('js/boot.js').replace("if (typeof Net === 'undefined') return;",'return;')
campaign=';\n'.join(inv if p=='js/inventory.js' else files[p] for p in scripts)
campaign=campaign.replace('/network-lobby.html','/online/arena.html').replace('_t("Полный экран")','_t("Во весь экран")')
(root/'game.js').write_text(campaign+';\n'+boot)
for p in ['hm-account-client.js','hm-online-account.js','hm-network-lobby.js','hm-network-lobby-ui.js']:
    (root/p).write_text(source('js/'+p).replace('/network-lobby.html','/online/arena.html').replace('/#hm-arena','/online/battle.html#hm-arena'))
(root/'screen.js').write_text(source('js/hm-online-screen.js'))
for page in ['index.html','battle.html','arena.html']:
    target=root/page
    extra='<script src="/online/hm-account-client.js"></script><script src="/online/hm-online-account.js"></script>' if page=='index.html' else ''
    page_html=re.sub(r"""<link\b[^>]*\brel=["']manifest["'][^>]*>|<meta\b[^>]*\bname=["']apple-mobile-web-app-capable["'][^>]*>""",'',target.read_text(),flags=re.I)
    target.write_text(page_html.replace('</head>','<link rel="manifest" href="/online/app.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes"></head>').replace('</body>','<script src="/online/screen.js"></script>'+extra+'</body>'))
icons=[dict(icon,src='/'+icon['src']) for icon in json.loads(source('manifest.webmanifest'))['icons']]
(root/'app.webmanifest').write_text(json.dumps({
    'name':'Хрупкий мир Онлайн','short_name':'ХМ','scope':'/online/','start_url':'/online/',
    'display':'fullscreen','background_color':'#211b14','icons':icons
},ensure_ascii=False))
for path in root.glob('*.js'):
    subprocess.run(['/opt/wip-runtime/node24/bin/node','--check',str(path)],check=True)
print('HM ONLINE BUILD OK',len(scripts),len(styles))
