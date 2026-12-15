"""Use isolated mail delivery and real HTTPS, PostgreSQL and systemd on disposable runners."""
import hashlib,runpy,os,secrets,shutil,subprocess,tempfile
from pathlib import Path
if os.environ.get('GITHUB_ACTIONS')!='true':raise SystemExit('Disposable runner only')
m=runpy.run_path('ops/activate-login.py')
conf=m['NGINX']
assert conf.read_text().count('listen 127.0.0.1:8910;')==2
subprocess.run(['openssl','req','-x509','-nodes','-newkey','rsa:2048','-keyout','/root/wip.key','-out','/root/wip.crt','-days','1','-subj','/CN=wipgame.ru','-addext','subjectAltName=DNS:wipgame.ru,DNS:wiparena.ru'],check=True,stderr=subprocess.DEVNULL)
conf.write_text(conf.read_text().replace('listen 127.0.0.1:8910;',"""listen 127.0.0.1:8910;
    listen 127.0.0.1:443 ssl;
    ssl_certificate /root/wip.crt;
    ssl_certificate_key /root/wip.key;"""))
with open('/etc/hosts','a') as f:f.write('\n127.0.0.1 wipgame.ru wiparena.ru\n')
os.environ['SSL_CERT_FILE']='/root/wip.crt'
mailbox=Path('/run/wip-ci-mail')
mailbox.mkdir(mode=0o700)
shutil.chown(mailbox,user='wip_auth')
for game in ['hm','psr']:
    folder=m['UNITS']/('wip-id-'+game+'.service.d')
    folder.mkdir()
    (folder/'ci.conf').write_text('[Service]\nReadWritePaths=/run/wip-ci-mail\n')
with tempfile.TemporaryDirectory() as tmp:
    src=Path(tmp)/'accounts'
    shutil.copytree(m['SOURCE'],src,ignore=shutil.ignore_patterns('node_modules'))
    smtp=src/'smtp.py'
    smtp.write_text(smtp.read_text().replace("if __name__=='__main__':", """class Outbox:
    def send_message(self,msg):
        import re
        assert msg['To']=='player@example.invalid'
        code=re.search(r'(?m)^[0-9]{6}$',msg.get_body(preferencelist=('plain',)).get_content())[0]
        Path('/run/wip-ci-mail/last').write_text(code)
        return {}
    def close(self):pass
def connect(config):return Outbox()
if __name__=='__main__':"""))
    m['install'].__globals__['SOURCE']=src
    m['install'](dict(sender='noreply@wipgame.ru',host='invalid',password='fake',key=secrets.token_hex(32)))
