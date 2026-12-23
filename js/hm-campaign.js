(async()=>{
'use strict';
const endpoint='/api/v1/save',arena='/online/arena.html',key='gem-match-profile-v2';
const badge=document.createElement('button');
badge.style.cssText='position:fixed;z-index:2147483646;top:max(6px,env(safe-area-inset-top));left:6px;background:#251c13;color:#ffe3ab;border:1px solid #a58350;border-radius:8px;padding:9px;font:600 14px system-ui';
document.body.append(badge);
let inBattle=false;
let account,version,active,pending,halted=false,snapshot,started=false,dirty=false;
let journalKey,requestBody,releaseLock;
async function lockAccount(){
 if(!navigator.locks)return false;
 return new Promise((resolve,reject)=>{
  navigator.locks.request('hm-online-account:'+account,{ifAvailable:true},lock=>{
   resolve(!!lock);if(lock)return new Promise(done=>{releaseLock=done});
  }).catch(reject);
 });
}
const journalPrefix='hm-cloud-v1:';
function persist(){
 try{
  if(!active&&!pending){if(journalKey)localStorage.removeItem(journalKey);return}
  if(!journalKey){journalKey=journalPrefix+account+':'+crypto.randomUUID();try{sessionStorage.setItem('hm-online-journal:'+account,journalKey)}catch{}}
  localStorage.setItem(journalKey,JSON.stringify({account,version,requestBody,pending}));
 }catch{badge.title='Не удалось создать резервную копию несохранённого прогресса.'}
}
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
 const r=await fetch(endpoint,{cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(r.status===401){if(account!==undefined)return stop('Сессия завершена. Войдите снова.');location.replace(arena+'#start');return}
 if(!r.ok)throw Error();
 const {save,account:owner}=await r.json();
 if(typeof owner!=='string'||!owner)throw Error('missing-account');
 if(account!==undefined&&owner!==account){stop('Аккаунт изменился. Откройте игру заново.');return}
 account=owner;
 if(save===null)return {version:null,data:null};if(!save)throw Error();
 if(!Number.isSafeInteger(save.revision)||save.revision<1||!Array.isArray(save.profile?.items)||!save.profile.faction)throw Error();
 return {version:save.revision,data:save.profile};
}
function committed(rev){
 version=rev;active=null;requestBody=null;dirty=!!pending;persist();
 badge.textContent=dirty?'Сохранение…':'⚔ Арена · ✓';return drain();
}
async function drain(){
 if(halted||active||!pending)return;
 active=pending;pending=null;
 badge.textContent='Сохранение…';
 const body=requestBody=JSON.stringify({account,version,request:crypto.randomUUID(),data:JSON.parse(active)});
 persist();
 return send(body);
}
function canonical(v){
 if(Array.isArray(v))return v.map(canonical);
 if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
 return v;
}
async function send(body){
 const job=JSON.parse(body),expected=job.version??0;
 const wire=JSON.stringify({account:job.account,expected,profile:job.data});
 for(let retry=0;!halted;retry++){
  try{
   const r=await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:wire,keepalive:new Blob([body]).size<60000,signal:AbortSignal.timeout(15000)});
   if(r.status===409){
    const remote=await read();
    if(!remote||halted)return;
    if(remote.version===expected+1&&JSON.stringify(canonical(remote.data))===JSON.stringify(canonical(job.data)))return committed(remote.version);
    if(journalKey){
     try{const backup=localStorage.getItem(journalKey);if(backup){localStorage.setItem('hm-conflict:'+crypto.randomUUID(),backup);localStorage.removeItem(journalKey)}}catch{}
    }
    return stop('Прогресс изменился на другом устройстве. Серверная версия сохранена. Локальные изменения не применены.');
   }
   if(r.status===401){persist();return stop('Требуется повторный вход. Несохранённый прогресс сохранён в резервной копии, если браузер разрешил запись.');}
   if(r.status===422||r.status===400||r.status===413||r.status===403||r.status===415)return stop('Сервер отклонил сохранение.');
   if(!r.ok)throw Error();
   const next=await r.json();if(next.account!==account||next.revision!==expected+1)return stop('Не удалось подтвердить ревизию.');
   return committed(next.revision);
  }catch{
   badge.textContent='Не сохранено · повтор…';
   await delay(Math.min(8000,800*(retry+1)));
  }
 }
}
window.addEventListener('beforeunload',e=>{if(dirty||active||pending){e.preventDefault();e.returnValue=''}});
badge.textContent='Загрузка героя…';
badge.onclick=()=>{if(started&&!inBattle&&!dirty&&!active&&!pending){if(!version)alert('Сначала создайте героя в игре.');else {let invite;try{invite=sessionStorage.getItem('hm007-invite')}catch{} location.href=arena+(/^[a-f0-9]{32}$/.test(invite||'')?'#invite='+invite:'')}}};
try{
 const save=await read();if(!save)return;
 if(Object.keys(localStorage).some(k=>k.startsWith('hm-online-pending-v1:'+account+':')))return stop('Осталась несохранённая сессия старой версии. Требуется сверка до входа.');
 const exclusive=await lockAccount();
 if(navigator.locks&&!exclusive)return stop('Игра уже открыта в другой вкладке. Закройте её и обновите страницу.');
 version=save.version;snapshot=save.data?JSON.stringify(save.data):null;
 // Never import the offline profile. Recover only a journal for the authenticated account.
 let candidates=[];
 try{for(let i=0;i<localStorage.length;i++){
  const k=localStorage.key(i);if(k?.startsWith(journalPrefix+account+':'))candidates.push(k);
 }}catch{}
 if(candidates.length){
  if(candidates.length!==1)return stop('Найдены несколько незавершённых сохранений. Требуется проверка прогресса.');
  // Without Web Locks, retain the conservative same-tab recovery rule.
  if(!exclusive){
   let own;try{own=sessionStorage.getItem('hm-online-journal:'+account)}catch{}
   if(own!==candidates[0])return stop('Есть незавершённое сохранение в другой вкладке. Вернитесь в неё.');
  }
  journalKey=candidates[0];
  const j=JSON.parse(localStorage.getItem(journalKey));
  if(j.account!==account)return stop('Не удалось проверить владельца резервной копии.');
  if(!j.requestBody&&j.version!==version)return stop('На сервере более новое сохранение. Резервная копия сохранена.');
  pending=j.pending;
  if(j.requestBody){
   const body=JSON.parse(j.requestBody);
   if(body.account!==account||body.version!==j.version)return stop('Повреждена резервная копия.');
   active=JSON.stringify(body.data);requestBody=j.requestBody;version=j.version;dirty=true;
   await send(requestBody);
  }else if(pending){dirty=true;await drain();}
  if(halted)return;
  const recovered=await read();if(!recovered)return;
  version=recovered.version;snapshot=recovered.data?JSON.stringify(recovered.data):null;
  journalKey=undefined;
 }
 window.HMCampaignStorage={
  getItem:k=>k===key?snapshot:null,
  removeItem(){},
  setItem(k,v){
   if(k!==key||halted||v===snapshot)return;
   let d;try{d=JSON.parse(v)}catch{return stop('Ошибка сериализации персонажа.')}
   if(!d||typeof d!=='object'||!Array.isArray(d.items))return stop('Повреждены данные героя.');
   snapshot=v;
   inBattle=!!(d.battle||d.activeBattle||d.ticket);if(inBattle)return;
   if(!version&&(!d.name||!d.gender||!d.faction))return;
   dirty=true;
   pending=v;persist();drain();
  }
 };
 const refresh=async()=>{
  if(inBattle||document.hidden||active||pending||dirty||halted)return;
  const prior=version;
  try{const newer=await read();if(newer&&prior===version&&!active&&!pending&&!dirty&&!inBattle&&!halted&&newer.version!==version)location.reload()}catch{}
 };
 setInterval(refresh,30000);window.addEventListener('focus',refresh);
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
 document.addEventListener('visibilitychange',refresh);
 window.addEventListener('online',refresh);
 window.addEventListener('wip-game-ready',()=>{started=true;
 const tools=document.getElementById('map-tools');
 if(tools){
  badge.style.cssText='display:block!important;white-space:nowrap';
  badge.className='mt-head';tools.prepend(badge);
 }
 if(!active&&!dirty)badge.textContent=version?'⚔ Арена · ✓':'⚔ Арена'},{once:true});
 const script=document.createElement('script');script.src='/online/game.js?hm007';
 window.addEventListener('error',e=>{if(!started&&e.filename&&new URL(e.filename,location.href).pathname==='/online/game.js')stop('Не удалось обработать серверный профиль. Прогресс не сброшен.');});
 script.onerror=()=>stop('Не удалось загрузить игру.');
 document.body.append(script);
}catch{stop('Профиль недоступен. Повторите загрузку.')}
})();
