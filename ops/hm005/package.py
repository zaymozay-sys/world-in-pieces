from pathlib import Path
import shutil,subprocess,sys,re
src=Path(sys.argv[1]).resolve()
pkg=Path(__file__).resolve().parent
out=Path(sys.argv[2]).resolve()
out.mkdir(exist_ok=False)
for folder,names in {
 'js':[k+'.js' for k in 'tiers balance hero items factions stones runes elixirs combat ammo'.split()],
 'server/accounts':['hm-'+k+'.cjs' for k in ['hero-model','network-http','network-identity']],
 'tools':['hm-'+k+'.cjs' for k in 'authoritative-card authoritative-battle authoritative-core authoritative-server authoritative-effects tactical-offline tactical-server tactical-rules'.split()],
}.items():
 target=out/'core'/folder
 target.mkdir(parents=True,exist_ok=True)
 for name in names:shutil.copy(src/folder/name,target)
shutil.copytree(src/'tools/vendor/hm-core',out/'core/tools/vendor/hm-core')
for p in pkg.glob('hm-authoritative-*.cjs'):shutil.copy(p,out/'core/tools')
shutil.copy(pkg/'hm-live.cjs',out/'core/server/accounts')
for name in ['admin.js','hm-analytics-http.cjs','hm-analytics-summary.cjs','schema.sql','install.sh','rollback.sh','README.md','service.conf']:
 if (pkg/name).exists():shutil.copy(pkg/name,out)
root=out/'online'
def source(path,src=src):
 if path=='js/hm-network-lobby.js':return (pkg/'hm-network-lobby.js').read_text()
 if path=='js/version.js':return (src/path).read_text().replace("GAME_VERSION = '3.0.7'", "GAME_VERSION = '3.0.9'")
 return (src/path).read_text()
build=(src/'tools/hm-online-build.py').read_text()
build=build[build.index("html=source('index.html')"):build.index("for path in root.glob('*.js')")]
import concurrent.futures
root.mkdir()
build=build.replace(".replace('data.testX10 ? 10 : 1'", ".replace('Profile.data.testX10 ? 10 : 1','1').replace('data.testX10 ? 10 : 1'")
exec(build)
for f in ['arena-sw.js','campaign.js','presence.js','hm-network-lobby.js','hm-network-lobby-ui.js']:shutil.copy(pkg/f,root)
campaign=root/'campaign.js'
campaign.write_text(campaign.read_text().replace('game.js?hm307fix1','game.js?hm309'))
for f in ['index','battle','arena']:
 p=root/(f+'.html')
 s=p.read_text().replace('</body>','<script src="/online/presence.js?hm309"></script></body>')
 s=s.replace('Проверочный сетевой режим без рейтинговых наград.','Бой на ваших персонажах без рейтинговых наград.')
 s=re.sub(r'<form id="hero-create".*?</form>', '<form id="hero-create" hidden></form>',s)
 s=re.sub(r'src="(/online/[^"]+\.js)"',r'src="\1?hm309"',s)
 p.write_text(s)
for p in root.glob('*.js'):subprocess.run(['node','--check',p],check=True)
