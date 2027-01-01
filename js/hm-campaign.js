(async()=>{
'use strict';
const endpoint='/api/v1/save',arena='/online/arena.html',key='gem-match-profile-v2';
const badge=document.createElement('button');
badge.className='hm-cloud-status';
badge.style.cssText='position:fixed;z-index:2147483646;top:max(6px,env(safe-area-inset-top));left:6px;background:#251c13;color:#ffe3ab;border:1px solid #a58350;border-radius:8px;padding:9px;font:600 14px system-ui';
document.body.append(badge);
let inBattle=false;
function promoStep(from,to,event){
 try{
  if(sessionStorage.getItem('hm351-entry')!==from)return;
  sessionStorage.setItem('hm351-entry',to);
  fetch('/qa/hm/hero',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({promo351:event}),keepalive:true}).catch(()=>{});
 }catch{}
}
function status(message){
 window.hmProgressStatus=message;
 const sync=document.getElementById('mm-sync');if(sync)sync.textContent=message;
 const label=document.getElementById('hm-progress-status');
 if(label)label.textContent=message;
 badge.title=message;
}
function offline(){status('Нет соединения с сервером');badge.textContent='Нет связи · повтор…'}
window.addEventListener('offline',()=>{if(!halted)offline()});
async function migrate(save){
 const parse=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
 const linkKey='wip-link-1:hm', queueKey='wip-pending-v1:hm:'+account;
 const link=parse(linkKey),queue=parse(queueKey),device=parse(key);
 const queued=queue?.account===account&&(queue.tail||queue.profile);
 const old=queued||device;
 if(!old?.pid||!old.name||!old.gender||!old.faction||!Array.isArray(old.items)||old.battle||old.ticket||old.activeBattle)return;
 const linked=link?.account===account&&link.hero===old.pid;
 if(!queued&&link&&!linked)return;
 if(!queued&&!linked&&old.pid!==save.data?.pid)return;
 const marker='hm303-migrated:'+account+':'+old.pid;
 if(localStorage.getItem(marker))return;
 const persistent=d=>{
  if(!d)return d;
  const {ui,uiVer,seenVersion,rotateHint,...progress}=d;
  return JSON.stringify(canonical(progress));
 };
 const raw=JSON.stringify(old),same=d=>persistent(old)===persistent(d);
 const backup=marker+':backup';
 if(!localStorage.getItem(backup))localStorage.setItem(backup,JSON.stringify({raw,save,link:linked?link:null,queue:queued?queue:null}));
 let known=same(save.data);
 if(!known&&!queued&&linked&&Number.isSafeInteger(link.revision)&&link.revision>0&&link.revision<save.version){
  try{
   const r=await fetch('/api/v1/history/'+link.revision,{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(r.ok){const h=await r.json();known=h.account===account&&h.save?.revision===link.revision&&same(h.save.profile)}
  }catch{}
 }
 // Legacy data stays in the backup. Only the revisioned journal can resume writes.
 localStorage.setItem(marker,known?"same":"server-authoritative");
 if(linked&&JSON.stringify(parse(linkKey))===JSON.stringify(link))localStorage.removeItem(linkKey);
}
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
// Resume the same write immediately on reconnect; keep the journal until confirmed.
const delay=ms=>new Promise(resolve=>{
 const done=()=>{clearTimeout(timer);window.removeEventListener('online',done);resolve();};
 const timer=setTimeout(done,ms);
 window.addEventListener('online',done,{once:true});
});
// A permanently rejected write must never be replayed on the next boot.
// Keep the original journal until a separate, readable copy exists.
function archiveWrite(prefix){
 const key=prefix+':'+crypto.randomUUID();
 const raw=JSON.stringify({account,version,requestBody,pending});
 function archive(){
  try{
   localStorage.setItem(key,raw);
   if(localStorage.getItem(key)!==raw)return false;
   if(journalKey){
    localStorage.removeItem(journalKey);
    if(localStorage.getItem(journalKey)!==null)return false;
   }
   dirty=false;active=pending=requestBody=journalKey=null;
   return true;
  }catch{return false}
 }
 return {archive,raw};
}
function stop(text,backup){
 if(halted)return;
 if(!badge.isConnected)document.body.append(badge);
 halted=true;
 let saved=!backup||backup.archive();
 const dialog=document.createElement('dialog');
 dialog.className='hm-recovery';
 dialog.setAttribute('aria-label','Восстановление прогресса');
 badge.hidden=true;
 const message=document.createElement('p'),reload=document.createElement('button');
 const show=()=>{
  let note=text;
  if(backup)note+=saved?' Локальная копия сохранена отдельно на этом устройстве.':' Не удалось сохранить отдельную копию. Скачайте её и освободите место в браузере.';
  status(note);message.textContent=note;
  badge.textContent=reload.textContent=!saved?'Повторить резервирование':backup?'Загрузить с сервера':'Повторить вход';
 };
 badge.onclick=reload.onclick=()=>{
  if(!saved){saved=backup.archive();show();return;}
  location.reload();
 };
 show();dialog.append(message,reload);
 if(backup){
  const download=document.createElement('button');
  download.textContent='Скачать локальную копию';
  download.onclick=()=>{
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([backup.raw],{type:'application/json'}));
   link.download='hm-recovery-'+Date.now()+'.json';link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  dialog.append(download);
 }
 dialog.oncancel=e=>e.preventDefault();document.body.append(dialog);dialog.showModal();
}
async function read(retry=false){
 let r;
 for(let attempt=0;!halted;attempt++){
  try{
   r=await fetch(endpoint,{cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(r.status!==408&&r.status!==429&&r.status<500)break;
   throw Error('temporary');
  }catch(e){
   if(!retry)throw e;
   offline();await delay(Math.min(8000,800*2**Math.min(attempt,4)));
  }
 }
 if(halted)return;
 if(r.status===401){if(account!==undefined)return stop('Сессия завершена. Войдите снова.');location.replace(arena+'#start');return}
 if(!r.ok)throw Error();
 const {save,account:owner,winter}=await r.json();
 if(typeof owner!=='string'||!owner)throw Error('missing-account');
 if(account!==undefined&&owner!==account){stop('Аккаунт изменился. Откройте игру заново.');return}
 account=owner;
 window.hmWinter=['m','f'].includes(winter?.gender)?winter:null;
 if(save===null)return {version:null,data:null};if(!save)throw Error();
 if(!Number.isSafeInteger(save.revision)||save.revision<1||!Array.isArray(save.profile?.items)||!save.profile.faction)throw Error();
 return {version:save.revision,data:save.profile};
}
function returnForGift(){
 try{
  if(sessionStorage.getItem('hm-new-referral')==='1'&&window.hmCanLeave?.()&&navigator.onLine){
   sessionStorage.removeItem('hm-new-referral');
   if(sessionStorage.getItem('hm-referral'))location.replace(arena+'#friends');
  }
 }catch{}
}
function committed(rev){
 if(!version&&rev)promoStep('start','created',13);
 status(pending?'Сохранение выполняется':'Прогресс сохранён');version=rev;active=null;requestBody=null;dirty=!!pending;persist();
 badge.textContent=dirty?'Сохранение…':'Сохранено';returnForGift();return drain();
}
async function drain(){
 if(halted||active||!pending)return;
 active=pending;pending=null;
 status('Сохранение выполняется');badge.textContent='Сохранение…';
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
 const keepalive=new Blob([wire]).size<60000;
 for(let retry=0;!halted;retry++){
  try{
   if(navigator.onLine===false){offline();await delay(8000);continue;}
   const r=await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:wire,keepalive,signal:AbortSignal.timeout(15000)});
   if(!r.ok)window.hmSaveErrors=(window.hmSaveErrors||0)+1;
   if(r.status===409){
    let remote;
    try{remote=await read(true);}
    catch{return stop('Не удалось проверить версию на сервере. Повторите вход.');}
    if(!remote||halted)return;
    if(remote.version===expected+1&&JSON.stringify(canonical(remote.data))===JSON.stringify(canonical(job.data)))return committed(remote.version);
    return stop('Прогресс изменился на другом устройстве. Локальные изменения не применены.',archiveWrite('hm-conflict'));
   }
   if(r.status===401){persist();return stop('Требуется повторный вход. Несохранённый прогресс сохранён в резервной копии, если браузер разрешил запись.');}
   if(r.status===422||r.status===400||r.status===413||r.status===403||r.status===415)return stop('Сервер отклонил сохранение.',archiveWrite('hm-rejected'));
   if(!r.ok)throw Error();
   const next=await r.json();if(next.account!==account||next.revision!==expected+1)return stop('Не удалось подтвердить ревизию.');
   return committed(next.revision);
  }catch{
   window.hmSaveErrors=(window.hmSaveErrors||0)+1;
   offline();
   await delay(Math.min(8000,800*(retry+1)));
  }
 }
}
window.addEventListener('beforeunload',e=>{if(dirty||active||pending){e.preventDefault();e.returnValue=''}});
badge.textContent='Загрузка героя…';
window.hmVerifyExit=async()=>{
 if(inBattle||window.hmMapSearch||document.body.classList.contains('mode-battle'))throw Error('Завершите бой или отмените поиск на Арене.');
 for(let n=0;n<40&&!halted&&(dirty||active||pending);n++)await new Promise(resolve=>setTimeout(resolve,150));
 const safe=()=>started&&!inBattle&&!halted&&!dirty&&!active&&!pending&&!window.hmMapSearch;
 if(!safe()||navigator.onLine===false)throw Error('Не удалось подтвердить сохранение. Выход отменён.');
 const remote=await read();
 if(!safe()||!remote||(remote.version??0)!==(version??0))throw Error('Версия героя изменилась. Обновите страницу.');
 const response=await fetch('/qa/hm/hero',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({zone:'game',peek:true,visible:false}),signal:AbortSignal.timeout(8000)});
 if(!response.ok||!safe()||(await response.json()).active||!safe())throw Error('Проверьте связь, сохранение и незавершённый бой.');
};
window.hmCanLeave=()=>started&&!inBattle&&!halted&&!dirty&&!active&&!pending&&!!version;
window.hmEnterArena=action=>{
 if(!window.hmCanLeave()||!navigator.onLine)return alert(window.hmProgressStatus||'Дождитесь сохранения героя.');
 let invite;try{invite=sessionStorage.getItem('hm007-invite')}catch{}
 location.href=arena+(action==='friends'?'#friends':action==='history'?'#history':/^[a-f0-9]{32}$/.test(invite||'')?'#invite='+invite:action==='invite'?'#invite-friend':'');
};
try{
 const save=await read(true);
 if(!save)return;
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
  pending=j.pending;
  if(!j.requestBody&&j.version!==version){
   version=j.version;
   return stop('Версии сохранений различаются.',archiveWrite('hm-conflict'));
  }
  if(j.requestBody){
   const body=JSON.parse(j.requestBody);
   if(body.account!==account||body.version!==j.version)return stop('Повреждена резервная копия.');
   active=JSON.stringify(body.data);requestBody=j.requestBody;version=j.version;dirty=true;
   await send(requestBody);
  }else if(pending){dirty=true;await drain();}
  if(halted)return;
  const recovered=await read(true);if(!recovered)return;
  if(version&&(recovered.version??0)<version)return stop('Сервер ещё не вернул принятую версию. Повторите вход.');
  version=recovered.version;snapshot=recovered.data?JSON.stringify(recovered.data):null;
  journalKey=undefined;
 }
 if(!candidates.length&&!save.data?.hm304){
  await migrate(save);
  if(pending){snapshot=pending;await drain();if(halted)return}
 }
 status(version?'Прогресс сохранён':'Создайте героя');
 const initial=snapshot&&JSON.parse(snapshot);
 if(initial?.hm304){
  window.hmResume304=initial.hm304;inBattle=true;
  delete initial.hm304;snapshot=JSON.stringify(initial);
 }
 window.HMCampaignStorage={
  getItem:k=>k===key?snapshot:null,
  removeItem(){},
  setItem(k,v){
   if(k!==key||halted||v===snapshot)return;
   let d;try{d=JSON.parse(v)}catch{return stop('Ошибка сериализации персонажа.')}
   if(!d||typeof d!=='object'||!Array.isArray(d.items))return stop('Повреждены данные героя.');
   if(window.hmResume304&&!d.hm304)return;
   if(d.activeBattle||d.ticket)return;
   if(d.battle){
    if(!inBattle)promoStep('created','battle',14);
    inBattle=true;
    if(!d.hm304)return;
    // Never send the local interrupted-game marker to the cloud API.
    d.battle=null;
    v=JSON.stringify(d);
   }else{
    if(inBattle)promoStep('battle','done',15);
    inBattle=false;
   }
   if(v===snapshot)return;
   snapshot=v;
   if(!version&&(!d.name||!d.gender||!d.faction))return;
   dirty=true;
   pending=v;persist();drain();
  }
 };
 let refreshing=false;
 const refresh=async()=>{
  if(refreshing||document.hidden||active||pending||dirty||halted||navigator.onLine===false)return;
  refreshing=true;
  const prior=version;
  try{const newer=await read();if(newer&&prior===version&&!active&&!pending&&!dirty&&!halted&&newer.version!==version)return location.reload();
   if(newer&&!active&&!dirty&&!halted){status(version?'Прогресс сохранён':'Создайте героя');badge.textContent=version?'Сохранено':'Создайте героя'}
  }catch{if(!halted&&!active&&!dirty&&prior===version)offline()}finally{refreshing=false;}
 };
 setInterval(refresh,30000);window.addEventListener('focus',refresh);
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
 document.addEventListener('visibilitychange',refresh);
 // Retry a failed local journal write on mobile suspend, without a second PUT.
 const checkpoint=()=>{if(!halted&&(active||pending))persist()};
 window.addEventListener('pagehide',checkpoint);
 document.addEventListener('freeze',checkpoint);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint()});
 window.addEventListener('online',refresh);
 window.addEventListener('wip-game-ready',()=>{started=true;returnForGift();
 const online=document.getElementById('mm-online');
 if(online)online.hidden=false;
 const sync=document.getElementById('mm-sync');
 if(sync)sync.textContent=window.hmProgressStatus||'Проверка сохранения…';
 badge.remove();
 if(!active&&!dirty)badge.textContent=version?'Сохранено':'Создайте героя'},{once:true});
 const script=document.createElement('script');script.src='/online/game.js?hm307fix1';
 window.addEventListener('error',e=>{if(!started&&e.filename&&new URL(e.filename,location.href).pathname==='/online/game.js')stop('Не удалось обработать серверный профиль. Прогресс не сброшен.');});
 script.onerror=()=>stop('Не удалось загрузить игру.');
 document.body.append(script);
}catch{stop('Профиль недоступен. Повторите загрузку.')}
})();
