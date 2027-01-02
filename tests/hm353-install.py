from pathlib import Path
import tempfile,os,shutil,subprocess,sys
mock=Path('tests/hm311-install.py').read_text().split('mock="""')[1].split('"""')[0].replace('grep -q 3.1.1.STRICT "$W/game.js"','grep -Fq hm353 "$W/index.html"').replace('grep -q hm311 "$W/index.html"','grep -Fq hm353 "$W/index.html"')
mock=mock.replace('runuser) if','''runuser) if [[ "$*" == *hm_arena.health* && "$*" != *has_function_privilege* ]]; then if [[ "$SC" == health_stale ]]; then echo 0; else echo 1; fi
 elif''')
mock=mock.replace('curl) if','curl) if [[ "$*" == *18145* ]]; then printf 403; elif')
for version in [next(v for v in ("3.5.2","3.5.1","3.5.0","3.4.9") if (Path(sys.argv[1])/v).exists())]:
 for sc in ['sql_failure','bad_dump','health_stale','success','active','race','verify_failure','health_failure','corrupt']:
  with tempfile.TemporaryDirectory() as d:
   t=Path(d); p=t/'pkg'; shutil.copytree(sys.argv[1],p); shutil.copytree(p/version,t/'live')
   (t/'wip_hm.dump').write_text('mock')
   (t/'checksums').write_bytes(subprocess.check_output(['sha256sum','wip_hm.dump'],cwd=t))
   w=t/'live/online';r=t/'live/core'
   (w/"hall").mkdir(exist_ok=True)
   (t/'live/admin-analytics').mkdir(exist_ok=True)
   (t/'live/server/accounts').mkdir(parents=True,exist_ok=True)
   for name in ['systemctl','runuser','curl']:
    f=t/name;f.write_text(mock);f.chmod(0o700)
   s=(p/'update.sh').read_text().replace('$EUID','0').replace('/root/',d+'/').replace('/run/',d+'/').replace('/opt/hm005',str(r)).replace('/opt/hm-analytics/current',str(t/'live')).replace('(opt|srv|var/www)','tmp').replace('sleep 1','true')
   (p/'mock.sh').write_text(s)
   def run(mode,arg,yes=True):
    x=subprocess.run(['bash',p/'mock.sh',mode,arg],env=dict(os.environ,D=d,W=str(w),R=str(r),SC=sc,PATH=d+':'+os.environ['PATH']),capture_output=True)
    assert (x.returncode==0)==yes,(sc,x.stdout,x.stderr)
   if sc=='success':
    run('plan',w);assert (t/'hm-arena-plan').is_file()
    run('cancel-plan',w);assert not (t/'hm-arena-plan').exists()
   run('check',w,sc!='active')
   if sc=='bad_dump': (t/'wip_hm.dump').write_text('changed')
   run('install',w,sc in ['success','corrupt'])
   if sc in ['success','corrupt']:
    run('verify',w)
    assert not (t/'hm-arena-maintenance').exists()
    b=Path((p/'BACKUP').read_text().strip())
    if sc=='corrupt':
     (b/'online/game.js').write_text('bad');run('rollback',b,False);run('verify',w);continue
    run('rollback',b)
   assert not (t/'stopped').exists() and not (t/'hm-arena-maintenance').exists()

   (w/"hall").rmdir()
   for folder in ["admin-analytics","server/accounts","server"]:
    if not (p/version/folder).exists(): (t/"live"/folder).rmdir()
   subprocess.run(['diff','-qr',p/version,t/'live'],check=True)

print('9 mock scenarios passed')
