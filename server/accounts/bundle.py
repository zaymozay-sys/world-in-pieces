from pathlib import Path
import sys
root=Path(__file__).resolve().parent
def bundle(game):
    sync=(root/'sync.mjs').read_text().replace('export function ','function ')
    binding=(root/'cabinet.js').read_text()+'\n'+(root/'game-binding.js').read_text()
    return "'use strict';(()=>{\n"+sync+"\n"+binding+"\ntry{installGameSync('"+game+"')}catch{}\n})();\n"
def patch(path,old,new):
    source=path.read_text()
    if source.count(old)!=1: raise ValueError(old)
    path.write_text(source.replace(old,new))
if __name__=='__main__':
    out=Path(sys.argv[1])
    js=out/'psr-isolation.js'
    marker='try{native.setItem(progressKey,JSON.stringify(v));}catch{return false;}'
    patch(js,marker,marker+"\n  if(!dev&&!v.ticket&&!v.activeBattle)try{window.WipCloud?.capture('psr',v)}catch{}")
    patch(js,'importSave(text){','importSave(text,restore=false){')
    patch(js,'if(!native||native.getItem(progressKey)!==null||native.getItem(backupKey)!==null)return false;',
          "if(!native||(!restore&&(native.getItem(progressKey)!==null||native.getItem(backupKey)!==null)))return false;\n    if(restore&&readProgress()&&(busy(readProgress())||native.getItem(progressKey+':before-cloud')!==native.getItem(progressKey)||!native.getItem(progressKey)))return false;")
    patch(out/'psr-battle-host.js','content.append(transfer,message);',
          (root/'arena-invite.js').read_text()+"transfer.prepend(button('wip-account','Личный кабинет',()=>{}));content.append(transfer,message);")
    js.write_text(bundle('psr')+js.read_text())
    patch(out/'index.html',"connect-src 'none';","connect-src https://wiparena.ru/api/v1/;")
