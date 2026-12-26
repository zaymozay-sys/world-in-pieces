"""Run against unpacked 3.1.0 and 3.1.1 package trees. All service calls are mocked."""
import os, pathlib, shutil, subprocess, sys, tempfile, hashlib
Path=pathlib.Path
old,new=map(Path,sys.argv[1:])
src=Path(__file__).resolve().parents[1]
script=(src/'ops/hm005/update311.sh').read_text()
mock="""#!/bin/bash
case ${0##*/} in
systemctl) case $1 in
 show) echo "$R";;
 stop) touch "$D/stopped";;
 start) rm -f "$D/stopped";;
 is-active) [[ ! -f "$D/stopped" ]] && { [[ "$SC" != health_failure ]] || ! grep -q 3.1.1.STRICT "$W/game.js"; };;
 esac;;
runuser) if [[ "$*" == *to_regprocedure* || "$*" == *has_function_privilege* ]]; then echo t
 elif [[ "$*" == *"-f -"* ]]; then cat >/dev/null; [[ "$SC" != sql_failure ]]
 elif [[ "$*" == *"DROP FUNCTION"* ]]; then exit 0
 elif [[ "$SC" == active || ( "$SC" == race && -f "$D/stopped" ) ]]; then echo 1; else echo 0; fi;;
curl) if [[ "$*" == *18144* ]]; then printf 401; else
 f=${@: -1}; f=${f#*/online/}
 if [[ "$SC" == verify_failure && "$f" == index.html ]] && grep -q hm311 "$W/index.html"; then echo bad; else cat "$W/$f"; fi; fi;;
esac
""".replace('grep -q 3.1.1.STRICT "$W/game.js"','grep -q hm311 "$W/index.html"')
for scenario in ['success','active','race','verify_failure','health_failure','corrupt','bad_sha','sql_failure']:
 with tempfile.TemporaryDirectory(dir='/tmp') as tmp:
  d=Path(tmp); w=d/'web'; r=d/'server'; b=d/'backup'; pkg=d/'pkg'; bin=d/'bin'; bin.mkdir()
  shutil.copytree(old/'online',w); shutil.copytree(old/'core',r)
  shutil.copytree(new,pkg)
  s=script.replace('^/(opt|srv|var/www)/','^/tmp/').replace('/opt/hm005',str(r)).replace('/root/hm311-backup',str(b)).replace('/run/hm-deploy.lock',str(d/'lock')).replace('/opt/wip-runtime/node24/bin/node',shutil.which('node')).replace('/opt/wip-accounts-1/node_modules',str(src/'server/node_modules')).replace('sleep 1','sleep 0.01').replace('$EUID == 0','$EUID == '+str(os.geteuid()))
  (pkg/'update.sh').write_text(s)
  sha='a'*40
  (pkg/'COMMIT').write_text(sha)
  (pkg/'MANIFEST').write_text(''.join(hashlib.sha256(f.read_bytes()).hexdigest()+'  '+str(f.relative_to(pkg))+'\n' for f in pkg.rglob('*') if f.is_file() and f.name!='MANIFEST'))
  for f in ['systemctl','runuser','curl']:
   (bin/f).write_text(mock);(bin/f).chmod(0o755)
  env=dict(os.environ,PATH=str(bin)+':'+os.environ['PATH'],R=str(r),W=str(w),D=tmp,SC=scenario)
  def run(mode):
   return subprocess.run(['bash',str(pkg/'update.sh'),mode,'b'*40 if scenario=='bad_sha' else sha,str(w)],env=env,capture_output=True,text=True)
  x=run('install')
  expected=scenario in ['success','corrupt']
  assert (x.returncode==0)==expected,(scenario,x.stderr,x.stdout)
  if expected:
   assert run('verify').returncode==0
   if scenario=='corrupt':
    (b/'online/game.js').write_text('damaged')
    assert run('rollback').returncode!=0 and run('verify').returncode==0
    shutil.copy(old/'online/game.js',b/'online/game.js')
   assert run('rollback').returncode==0
  for sub,path in [('online',w),('core',r)]: subprocess.run(['diff','-qr',old/sub,path],check=True)
  assert not (d/'stopped').exists()
  print(scenario,'PASS',flush=True)
