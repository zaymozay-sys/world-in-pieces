(async()=>{
'use strict';
const endpoint='/qa/hm/campaign',arena='/online/arena.html',key='gem-match-profile-v2';
const badge=document.createElement('button');
badge.style.cssText='position:fixed;z-index:2147483646;top:max(6px,env(safe-area-inset-top));left:6px;background:#251c13;color:#ffe3ab;border:1px solid #a58350;border-radius:8px;padding:9px;font:600 14px system-ui';
document.body.append(badge);
let version,active,pending,halted=false,snapshot,started=false;
function stop(text){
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
 const {save}=await r.json();
 if(!save)return {version:null,data:null};
 if(!save.version||!save.data?.items||!save.data.faction)throw Error();
 return save;
}
async function drain(){
 if(halted||active||!pending)return;
 active=pending;pending=null;
 badge.textContent='Сохранение…';
 let body=JSON.stringify({version,request:crypto.randomUUID(),data:JSON.parse(active)});
 for(let retry=0;!halted;retry++){
  try{
   if(!version){
    const {name,gender,faction}=JSON.parse(active);
    const init=await fetch('/qa/hm/hero',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,gender,faction})});
    if(init.status===200||init.status===409)return location.reload();
    if(init.status===400)return stop('Уточните имя героя.');
    if(!init.ok)throw Error();
    const first=await read();if(!first?.version)throw Error();
    version=first.version;body=JSON.stringify({...JSON.parse(body),version});
   }
   const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:new Blob([body]).size<60000,signal:AbortSignal.timeout(15000)});
   if(r.status===409)return stop('На сервере уже есть более новое сохранение.');
   if(r.status===401)return stop('Требуется повторный вход.');
   if(r.status===400||r.status===413)return stop('Сервер отклонил сохранение.');
   if(!r.ok)throw Error();
   const next=await r.json();if(!next.version)throw Error();
   version=next.version;active=null;badge.textContent='⚔ С другом · ✓';
   return drain();
  }catch{
   badge.textContent='Не сохранено · повтор…';
   await new Promise(resolve=>setTimeout(resolve,Math.min(8000,800*(retry+1))));
  }
 }
}
window.addEventListener('beforeunload',e=>{if(!halted&&(active||pending)){e.preventDefault();e.returnValue=''}});
badge.textContent='Загрузка героя…';
badge.onclick=()=>{if(started&&!active&&!pending){if(!version)alert('Сначала создайте героя в игре.');else location.href=arena}};
try{
 const save=await read();if(!save)return;
 version=save.version;snapshot=save.data?JSON.stringify(save.data):null;
 window.HMCampaignStorage={
  getItem:k=>k===key?snapshot:null,
  removeItem(){},
  setItem(k,v){if(k!==key||halted||v===snapshot)return;snapshot=v;
   if(!version){const d=JSON.parse(v);if(!d.name||!d.gender||!d.faction)return}
   pending=v;drain()}
 };
 const refresh=async()=>{
  if(document.hidden||active||pending||halted)return;
  const prior=version;
  try{const newer=await read();if(newer&&prior===version&&!active&&!pending&&newer.version!==version)location.reload()}catch{}
 };
 window.addEventListener('focus',refresh);
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
 document.addEventListener('visibilitychange',refresh);
 window.addEventListener('online',refresh);
 window.addEventListener('wip-game-ready',()=>{started=true;if(!active)badge.textContent=version?'⚔ С другом · ✓':'⚔ С другом'},{once:true});
 const script=document.createElement('script');script.src='/online/game.js';
 script.onerror=()=>stop('Не удалось загрузить игру.');
 document.body.append(script);
}catch{stop('Профиль недоступен. Повторите загрузку.')}
})();