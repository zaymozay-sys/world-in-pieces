'use strict';
// Update an existing 3.0.3 installation only. Keep the original 005 backup and rollback.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const base=require('./hm-deploy-3.0.2.cjs'), refresh=require('./hm005/refresh.cjs');
const archive=require('./hm-3.0.4-archive.cjs');
const redirect='<!doctype html><meta charset="utf-8"><title>Хрупкий мир</title><script>location.replace("/online/"+location.search+location.hash)</script><a href="/online/">Открыть игру</a>\n';
function http(url){
 return execFileSync('curl',['--resolve','wipgame.ru:443:127.0.0.1','-fsS','--max-time','15','https://wipgame.ru'+url],{maxBuffer:32*1024*1024});
}
function replace(file,bytes){
 const tmp=file+'.hm304-'+process.pid;
 fs.writeFileSync(tmp,bytes,{flag:'wx',mode:0o644});
 fs.chmodSync(tmp,0o644);fs.renameSync(tmp,file);
}
function verifyPackage(dir){
 const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
 for(const file of ['game','battle']){
  const bundle=read('online/'+file+'.js');
  for(const mark of ['function restrictionRepair','protectRestrictedTurn(', 'ordinaryMob','hm-records','checkpoint304','restore304','3.0.4'])
   if(!bundle.includes(mark))throw Error(file+' missing '+mark);
 }
 if(!read('online/game.js').includes('MapView.resume304(window.hmResume304)')||!read('online/game.js').includes('const localStorage=window.HMCampaignStorage')||
 !read('online/index.html').includes('campaign.js?hm304')||
 !read('online/css/battle-finish.css').includes('.mc-ab-t')||
 !read('online/hm-online-account.js').includes('hm-progress-status')||
 !read('core/js/combat.js').includes('mobLevel')||
 !read('core/server/accounts/hm-live.cjs').includes("database:'wip_hm'")||
 read('online/campaign.js')!==fs.readFileSync(path.join(__dirname,'../js/hm-campaign.js'),'utf8'))throw Error('Unexpected 005 output');
}
function main([action,onlineArg,rootArg]){
 if(!['install','check'].includes(action))throw Error('check|install [online-dir] [web-root]');
 const ctx=base.createContext(),state=base.detectState(ctx),online=base.locateOnline(ctx,onlineArg);
 base.validatePreflight(ctx,online,state);
 if(!state.hm005||!state.accountsInstalled)throw Error('Existing 3.0.3 required');
 const web=fs.realpathSync(rootArg||(fs.existsSync('/srv/wip-games/wipgame.ru/current/index.html')?'/srv/wip-games/wipgame.ru/current':path.dirname(online))),home=path.join(web,'index.html');
 if(!fs.lstatSync(home).isFile()||web===online)throw Error('Expected regular site index');
 const old=fs.readFileSync(home);
 if(!old.toString().includes('Хрупкий мир')||!http('/').equals(old)||!http('/online/').equals(fs.readFileSync(path.join(online,'index.html'))))throw Error('Check Nginx root and online paths');
 for(const asset of ['art/ui/bg-battle.webp','art/ui/bg-castle.webp']){
  if(!http('/'+asset).equals(fs.readFileSync(path.join(ctx.repo,asset))))throw Error('Check artwork '+asset);
 }
 if(!http('/online/campaign.js').equals(fs.readFileSync(path.join(online,'campaign.js'))))throw Error('Incorrect online directory');
 archive.verifyResources(web,path.join(ctx.repo,'js/art-files.js'));
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hm304-')),pkg=path.join(temp,'pkg'),r=refresh.createContext();
 try{
  ctx.buildPackage(pkg);verifyPackage(pkg);refresh.validateRefresh(r,pkg,online);
  console.log('ONLINE',online,'ROOT',web);
  if(action==='check')return;
  const {backup}=refresh.runRefresh(r,{packageDir:pkg,onlineDir:online});
  console.log('BACKUP',backup);
  let changed=false;
  try{
   fs.writeFileSync(path.join(backup,'index-before.html'),old,{flag:'wx',mode:0o600});
   fs.writeFileSync(path.join(backup,'web-root.txt'),web,{flag:'wx',mode:0o600});
   for(const name of ['index.html','campaign.js','game.js','battle.js','css/battle-finish.css','hm-online-account.js']){
    const bytes=fs.readFileSync(path.join(pkg,'online',name));
    if(!bytes.equals(fs.readFileSync(path.join(online,name)))||!bytes.equals(http('/online/'+name+'?hm304')))throw Error('Installed file mismatch '+name);
   }
   ctx.verify();
   if(!old.equals(fs.readFileSync(home)))throw Error('Homepage changed during update');
   replace(home,redirect);changed=true;
   if(http('/').toString()!==redirect)throw Error('Homepage mismatch');
   console.log('HM 3.0.4 OK');
  }catch(e){
   try{if(changed)replace(home,old)}finally{refresh.rollbackRefresh(r,backup)}
   throw e;
  }
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
}
module.exports={verifyPackage};
if(require.main===module)main(process.argv.slice(2));
