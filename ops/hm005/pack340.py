"""Inputs: extracted official 3.2.0 update, new package.cjs build, fresh output directory."""
from pathlib import Path
import hashlib,shutil,sys,subprocess
old,new,out=map(Path,sys.argv[1:])
subprocess.run(['sha256sum','--quiet','-c','MANIFEST'],cwd=old,check=True)
assert (old/'COMMIT').read_text().strip()=='a1be02f63d1e38d7ef36b38493021b32aed9e160'
out.mkdir()
(out/'COMMIT').write_bytes(subprocess.check_output(['git','rev-parse','HEAD']))
for name in ['3.1.7','3.1.9','3.2.0']:
 shutil.copytree(old/('next' if name=='3.2.0' else name),out/name)
shutil.copyfile('ops/hm005/update340.sh',out/'update.sh')
sql=(new/'arena-social.sql').read_text()
prefix='-- Arena 3.2.1.'
assert sql.count(prefix)==1
(out/'migration.sql').write_text("SET LOCAL lock_timeout = '10s';\nSET LOCAL statement_timeout = '120s';\n"+sql[sql.index(prefix):])
paths=[str(f.relative_to(old/'next')) for f in (old/'next').rglob('*') if f.is_file()]
paths.extend(['core/tools/hm-authoritative-chronicle.cjs','core/tools/hm-authoritative-world.cjs','core/server/accounts/hm-elo.cjs','core/server/accounts/rating.cjs','online/css/map-controls.css','online/hall/cup.svg','online/hall/gallery.webp','online/hall/shields.webp'])
for name in paths:
 dest=out/'next'/name
 dest.parent.mkdir(parents=True,exist_ok=True)
 shutil.copyfile(new/({'admin-analytics/admin.js':'admin.js','server/accounts/hm-analytics-http.cjs':'hm-analytics-http.cjs'}.get(name,name)),dest)
files=sorted(f for f in out.rglob('*') if f.is_file())
(out/'MANIFEST').write_text(''.join(hashlib.sha256(f.read_bytes()).hexdigest()+'  '+str(f.relative_to(out))+'\n' for f in files))
