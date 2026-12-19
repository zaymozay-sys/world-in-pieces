(async()=>{
'use strict';
const endpoint='/qa/hm/campaign',arena='/online/arena.html',key='gem-match-profile-v2';
const badge=document.createElement('button');
badge.style.cssText='position:fixed;z-index:2147483646;top:max(6px,env(safe-area-inset-top));left:6px;background:#251c13;color:#ffe3ab;border:1px solid #a58350;border-radius:8px;padding:9px;font:600 14px system-ui';
document.body.append(badge);
let account,version,active,pending,halted=false,snapshot,started=false,dirty=false;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function stop(text){
 if(halted)return;
 halted=true;badge.textContent=text+' · Обновить';
 badge.onclick=()=>location.reload();
 const dialog=document.createElement('dialog');
 dialog.style.cssText='background:#211b14;color:#ffe3ab;padding:22px;border:1px solid #ba9854;max-width:80vw';
 dialog.textContent=text+' ';
 const reload=document.createElement('button');reload.textContent='Загрузить с сервера';reload.onclick=()=>location.reload();dialog.append(reload);
 dialog.oncancel=e=>e.preventDefault();document.body.append(dialog);dialog.showModal();
}
async function read(){
 const r=await fetch(endpoint,{cache:'no-store'});
 if(r.status===401){location.replace(arena+'#start');return}
 if(!r.ok)throw Error();
 const {save,account:owner}=await r.json();
 if(typeof owner!=='string'||!owner)throw Error('missing-account');
 if(account!==undefined&&owner!==account){stop('Аккаунт изменился. Откройте игру заново.');return}
 account=owner;
 if(!save)return {version:null,data:null};
 if(!save.version||!save.data||!Array.isArray(save.data.items)||!save.data.faction)throw Error();
 return save;
}
async function drain(){
 if(halted||active||!pending)return;
 active=pending;pending=null;
 badge.textContent='Сохранение…';
 const body=JSON.stringify({account,version,request:crypto.randomUUID(),data:JSON.parse(active)});
 for(let retry=0;!halted;retry++){
  try{
   const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:new Blob([body]).size<60000,signal:AbortSignal.timeout(15000)});
   if(r.status===409){const error=await r.json();return stop(error.reason==='account-changed'?'Аккаунт изменился. Откройте игру заново.':'На сервере уже есть более новое сохранение.');}
   if(r.status===401)return stop('Требуется повторный вход.');
   if(r.status===400||r.status===413)return stop('Сервер отклонил сохранение.');
   if(!r.ok)throw Error();
   const next=await r.json();if(!next.version)throw Error();
   version=next.version;active=null;dirty=!!pending;badge.textContent=dirty?'Сохранение…':'⚔ С другом · ✓';
   return drain();
  }catch{
   badge.textContent='Не сохранено · повтор…';
   await delay(Math.min(8000,800*(retry+1)));
  }
 }
}
window.addEventListener('beforeunload',e=>{if(dirty||active||pending){e.preventDefault();e.returnValue=''}});
badge.textContent='Загрузка героя…';
badge.onclick=()=>{if(started&&!dirty&&!active&&!pending){if(!version)alert('Сначала создайте героя в игре.');else location.href=arena}};
try{
 const save=await read();if(!save)return;
 version=save.version;snapshot=save.data?JSON.stringify(save.data):null;
 window.HMCampaignStorage={
  getItem:k=>k===key?snapshot:null,
  removeItem(){},
  setItem(k,v){
   if(k!==key||halted||v===snapshot)return;
   let d;try{d=JSON.parse(v)}catch{return stop('Ошибка сериализации персонажа.')}
   if(!d||typeof d!=='object'||!Array.isArray(d.items))return stop('Повреждены данные героя.');
   snapshot=v;
   if(!version&&(!d.name||!d.gender||!d.faction))return;
   dirty=true;
   pending=v;drain();
  }
 };
 const refresh=async()=>{
  if(document.hidden||active||pending||dirty||halted)return;
  const prior=version;
  try{const newer=await read();if(newer&&prior===version&&!active&&!pending&&!dirty&&!halted&&newer.version!==version)location.reload()}catch{}
 };
 window.addEventListener('focus',refresh);
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
 document.addEventListener('visibilitychange',refresh);
 window.addEventListener('online',refresh);
 window.addEventListener('wip-game-ready',()=>{started=true;
 const tools=document.getElementById('map-tools');
 if(tools){
  badge.style.cssText='display:block!important;white-space:nowrap';
  badge.className='mt-head';tools.prepend(badge);
 }
 if(!active&&!dirty)badge.textContent=version?'⚔ С другом · ✓':'⚔ С другом'},{once:true});
 const script=document.createElement('script');script.src='/online/game.js';
 window.addEventListener('error',e=>{if(!started&&e.filename&&new URL(e.filename,location.href).pathname==='/online/game.js')stop('Не удалось обработать серверный профиль. Прогресс не сброшен.');});
 script.onerror=()=>stop('Не удалось загрузить игру.');
 document.body.append(script);
}catch{stop('Профиль недоступен. Повторите загрузку.')}
})();