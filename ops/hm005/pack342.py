"""Run from repo root with package.cjs builds of v3.4.0 and HEAD, then an unused destination."""
from pathlib import Path
import hashlib,shutil,sys,subprocess
old,new,out=map(Path,sys.argv[1:])
assert 'hm340' in (old/'online/index.html').read_text()
assert 'hm342' in (new/'online/index.html').read_text()
out.mkdir()
(out/'COMMIT').write_bytes(subprocess.check_output(['git','rev-parse','HEAD']))
shutil.copyfile('ops/hm005/update342.sh',out/'update.sh')
(out/'migration.sql').write_text("SET LOCAL lock_timeout = '10s';\nSET LOCAL statement_timeout = '120s';\n"+(new/'spark-vault.sql').read_text())
paths=[]
added=[]
for f in sorted(new.rglob('*')):
 if not f.is_file(): continue
 rel=f.relative_to(new)
 if rel.parts[0]=='online': dest=rel
 elif f.name=='admin.js': dest=Path('admin-analytics')/rel
 elif f.name in ('hm-analytics-http.cjs','hm-heart.cjs','hm-spark-vault.cjs','heart-model.json','spark-model.json'):
  dest=Path('server/accounts')/rel
 else: continue
 previous=old/rel
 if previous.exists() and f.read_bytes()==previous.read_bytes():continue
 for source,folder in [(previous,'3.4.0'),(f,'next')]:
  if source.exists():
   target=out/folder/dest
   target.parent.mkdir(parents=True,exist_ok=True)
   shutil.copyfile(source,target)
 (paths if previous.exists() else added).append(str(dest))
for name,items in [('paths',paths),('added',added)]:
 assert items
 (out/name).write_text(''.join(i+'\n' for i in items))
files=sorted(f for f in out.rglob('*') if f.is_file())
(out/'MANIFEST').write_text(''.join(hashlib.sha256(f.read_bytes()).hexdigest()+'  '+str(f.relative_to(out))+'\n' for f in files))
