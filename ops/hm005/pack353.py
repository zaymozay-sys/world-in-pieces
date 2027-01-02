"""Run from repo root with package.cjs builds of 3.4.9 and HEAD, then an unused destination."""
from pathlib import Path
import hashlib,shutil,sys,subprocess
old,new,out=map(Path,sys.argv[1:])
base=next(v for v in ('3.5.2','3.5.1','3.5.0','3.4.9') if 'hm'+v.replace('.','') in (old/'online/index.html').read_text())
assert ('hm'+base.replace('.','')) in (old/'online/index.html').read_text()
assert 'hm353' in (new/'online/index.html').read_text()
oldsql=(old/'arena-social.sql').read_text()
sql=(new/'arena-social.sql').read_text()
assert sql.startswith(oldsql)
assert "!ckLists['l-deco']" in (new/'online/game.js').read_text()
out.mkdir()
(out/'upgrade.sql').write_text(sql[len(oldsql):])
(out/'COMMIT').write_bytes(subprocess.check_output(['git','rev-parse','HEAD']))
(out/'update.sh').write_text(Path('ops/hm005/update353.sh').read_text().replace('BASE_VERSION',base))
paths=[]
added=[]
for f in sorted(new.rglob('*')):
 if not f.is_file(): continue
 rel=f.relative_to(new)
 if rel.parts[0] in ('online','core'): dest=rel
 elif f.name=='admin.js': dest=Path('admin-analytics')/rel
 elif f.name in ('hm-authoritative-faces.cjs','hm-analytics-http.cjs','hm-heart.cjs','hm-spark-vault.cjs','heart-model.json','spark-model.json'):
  dest=Path('server/accounts')/rel
 else: continue
 previous=old/rel
 if previous.exists() and f.read_bytes()==previous.read_bytes():continue
 for source,folder in [(previous,base),(f,'next')]:
  if source.exists():
   target=out/folder/dest
   target.parent.mkdir(parents=True,exist_ok=True)
   shutil.copyfile(source,target)
 (paths if previous.exists() else added).append(str(dest))
for name,items in [('paths',paths),('added',added)]:
 if name=="paths": assert items
 (out/name).write_text(''.join(i+'\n' for i in items))
files=sorted(f for f in out.rglob('*') if f.is_file())
(out/'MANIFEST').write_text(''.join(hashlib.sha256(f.read_bytes()).hexdigest()+'  '+str(f.relative_to(out))+'\n' for f in files))
