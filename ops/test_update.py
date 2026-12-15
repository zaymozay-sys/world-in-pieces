import runpy, tempfile, zipfile, json, hashlib, shutil
from pathlib import Path
from urllib.parse import urlparse

m=runpy.run_path(str(Path(__file__).with_name('wip-update')))
run=m['run']
env=run.__globals__
def fails(fn):
    try: fn()
    except (ValueError,OSError): return
    raise AssertionError('expected failure')
with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    env['ROOT']=root
    for key,(site,repo) in m['GAMES'].items():
        base=root/site
        old=base/'releases/1.0.0'
        old.mkdir(parents=True)
        link=base/'current'
        link.symlink_to(old)
        name=repo+'-'+('v' if key=='psr' else '')+'1.0.1.zip'
        files={'index.html':'<script src="js/app.js"></script>','js/app.js':'a','sw.js':'s','psr-isolation.js':'p','psr-battle-host.js':'h'}
        for file,val in files.items():
            (old/file).parent.mkdir(exist_ok=True)
            (old/file).write_text(val)
        (old/'version.json').write_text('{"v":"1.0.0"}')
        z=root/name
        with zipfile.ZipFile(z,'w') as f:
            for file,val in files.items(): f.writestr(file,val)
            f.writestr('version.json','{"v":"1.0.1"}')
        def fetch(url,dest,*args):
            if url.endswith('/latest'):
                dest.write_text(json.dumps(dict(tag_name='v1.0.1',draft=False,prerelease=False,assets=[dict(name=name),dict(name=name+'.sha256')])))
            elif url.endswith(name): shutil.copy(z,dest)
            elif url.endswith(name+'.sha256'): dest.write_text('0'*64 if mode=='bad' else hashlib.sha256(z.read_bytes()).hexdigest())
            else:
                file=urlparse(url).path.strip('/') or 'index.html'
                shutil.copy(link/file,dest)
                if mode=='http' and link.resolve()!=old:dest.write_text('bad')
        def backup():
            if mode=='backup': raise OSError('failed backup')
        env.update(fetch=fetch,backup=backup)
        for mode in ['bad','backup','http']:
            fails(lambda:run(key,'update'))
            assert link.resolve()==old
        mode='ok'
        run(key,'check')
        assert link.resolve()==old
        run(key,'update')
        assert link.resolve().name=='1.0.1'
        run(key,'update')
        run(key,'rollback')
        assert link.resolve()==old
        run(key,'update')
        assert link.resolve().name=='1.0.1'
    with zipfile.ZipFile(root/'evil.zip','w') as f:f.writestr('../escape','x')
    fails(lambda:m['extract'](root/'evil.zip',root/'folder'))
    assert not (root/'escape').exists()
    print('OK')
