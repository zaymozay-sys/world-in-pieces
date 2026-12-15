"""SMTP credentials are supplied by systemd, never as command arguments."""
import json,os,smtplib,ssl,sys
from pathlib import Path
from email.message import EmailMessage
from email.utils import formatdate,make_msgid

def connect(config):
    client=smtplib.SMTP_SSL(config['host'],465,timeout=7,context=ssl.create_default_context())
    client.login(config['sender'],config['password'])
    return client

def send(config,data):
    m=EmailMessage()
    m['To']=data['to']['address']
    m['From']='World in Pieces <'+config['sender']+'>'
    m['Subject']=data['subject']
    m['Date']=formatdate(localtime=False)
    m['Message-ID']=make_msgid(domain=config['sender'].split('@')[1])
    m.set_content(data['text'])
    m.add_alternative(data['html'],subtype='html')
    client=connect(config)
    try:
        if client.send_message(m): raise RuntimeError('delivery')
    finally:client.close()

if __name__=='__main__':
    config=json.loads((Path(os.environ['CREDENTIALS_DIRECTORY'])/'mail.json').read_bytes())
    send(config,json.load(sys.stdin))
