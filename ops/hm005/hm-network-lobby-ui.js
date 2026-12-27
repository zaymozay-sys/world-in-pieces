(function(){
'use strict';
if(typeof location!=='undefined'&&location.pathname!=='/online/arena.html'){location.replace('/online/arena.html'+location.hash);return;}
const api=HMNetworkLobby.create(),account=HMAccountClient.create(),el=id=>document.getElementById(id);
const inviteKey='hm007-invite';
let code=new URLSearchParams(location.hash.slice(1)).get('invite');
if(/^[a-f0-9]{32}$/.test(code||'')){try{sessionStorage.setItem(inviteKey,code)}catch{}}
const returnLink=el('return-game');
let blocked=null,historyRead=0;
let missingMessage='',availabilityAdvice='';
const login=el('login'),again=el('rematch');
let currentMatch=null,expired=false;
let heroReady=false,challenge=null,consentVersion=null;
const signout=el('signout');
const pendingKey='hm-arena-auth-pending-v1';
let pending=null;
try{pending=JSON.parse(sessionStorage.getItem(pendingKey)||'null')}catch{}
if(!pending||typeof pending.challenge!=='string'||!pending.challenge||typeof pending.email!=='string'||!pending.email||!Number.isFinite(pending.at)||Date.now()-pending.at>900000)pending=null;
function remember(value){pending=value;try{if(value)sessionStorage.setItem(pendingKey,JSON.stringify(value));else sessionStorage.removeItem(pendingKey)}catch{}}
function restore(){if(pending){el('email').value=pending.email;step(pending.challenge);el('status').textContent='Введите ранее полученный код из письма.';}}
async function refreshConsent(){
 try{
  const status=await account.status();
  consentVersion=typeof status.consentVersion==='string'&&status.consentVersion?status.consentVersion:null;
  el('consent-row').hidden=!consentVersion;
  el('consent-version').textContent=consentVersion?'(редакция '+consentVersion+')':'';
  return true;
 }catch{return false}
}
refreshConsent();
function step(value){
 challenge=value;el('email').readOnly=!!value;el('pin').hidden=el('reset').hidden=!value;
 el('code').required=!!value;el('code').value='';
 el('send').textContent=value?'Войти':'Получить код';
}
el('reset').onclick=()=>{remember(null);step(null);};
restore();
login.onsubmit=async e=>{
 e.preventDefault();if(busy)return;busy=true;login.inert=true;
 try{
  if(!consentVersion)await refreshConsent();
  if(!challenge){
   const email=el('email').value.trim();
   const data=await account.request(email);
   if(typeof data.challenge!=='string'||!data.challenge)throw Error('network');
   remember({challenge:data.challenge,email,at:Date.now()});
   step(data.challenge);el('status').textContent='Введите код из письма.';el('code').focus();
  }else{
   if(consentVersion&&!el('consent').checked){el('status').textContent=HMAccountClient.mapError({code:'consent_required'},{stage:'verify'});return;}
   const consent=consentVersion?HMAccountClient.consentPayload(consentVersion,true):undefined;
   await account.verify(challenge,el('code').value.trim(),consent);
   remember(null);
   location.reload();
  }
 }catch(e){
  if(e.code==='consent_required'||e.message==='consent_required')await refreshConsent();
  el('status').textContent=HMAccountClient.mapError(e,{stage:challenge?'verify':'request'});
 }
 finally{busy=false;login.inert=false;}
};
signout.onclick=async()=>{
 if(busy)return;busy=true;
 try{await account.logout();remember(null);location.reload();}
 catch(e){
  if(e.status===401){remember(null);location.reload();return;}
  el('status').textContent=HMAccountClient.mapError(e,{stage:'verify'});
 }finally{busy=false;}
};
const form=el('hero-create');
function arenaProfileAdvice(reason,detail){
 if(reason==='campaign-busy')return 'Завершите бой в кампании и вернитесь на арену.';
 if(reason==='profile-invalid'){
  const fields={identity:'имя или народ',experience:'опыт',inventory:'инвентарь'};
  const field=Object.hasOwn(fields,detail)?fields[detail]:'';
  return (field?'Не удалось прочитать '+field+' героя. ':'Не удалось собрать боевой профиль из данных героя. ')+'Откройте героя в кампании и вернитесь на арену. Сохранение не изменено.';
 }
 return 'Откройте сохранённую игру и затем снова зайдите на арену. Сохранение не изменено.';
}
async function refreshHero(){
 const data=await api.hero();
 blocked=data.blocked||null;
 availabilityAdvice=arenaProfileAdvice(blocked,data.detail);
 const past=el('past');
 if(past)past.hidden=false;
 remember(null);
 if(location.hash==='#start'){location.replace('/online/');return false}
 signout.hidden=false;login.hidden=true;heroReady=!!data.character&&!blocked;
 form.hidden=true;
 const profile=data.character?.profile;
 const nation=({human:'Люди',elf:'Эльфы',dwarf:'Гномы',lizard:'Ящеры'})[profile?.faction];
 let name=profile?.name||'';
 if(profile?.level&&nation)name+=' · '+nation+' · ур. '+profile.level;
 if(!data.character){
  const cloud=await fetch('/api/v1/save',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!cloud.ok)throw Object.assign(Error('cloud-unavailable'),{status:cloud.status});
  const payload=await cloud.json();
  if(payload.save===null){availabilityAdvice='';missingMessage='У этого аккаунта ещё нет сохранённого героя. Откройте игру и создайте персонажа.';set(returnLink,'textContent','Открыть игру и создать героя');}
  else if(payload.account&&payload.save?.revision>0&&payload.save.profile?.name&&payload.save.profile.faction&&Array.isArray(payload.save.profile.items)){
   // Display only. The match server independently loads both cards for the signed-in accounts.
   name=payload.save.profile.name;missingMessage='Сохранение найдено, но серверный профиль арены пока недоступен.';
   set(returnLink,'textContent','Вернуться в игру');
  }
  else if(payload.save?.profile){name=payload.save.profile.name||'';missingMessage='Сохранение найдено (ревизия '+payload.save.revision+'), но арена не видит героя. Прогресс не изменён.';set(returnLink,'textContent','Открыть сохранённую игру');}
  else throw Error('cloud-unavailable');
 }else{set(returnLink,'textContent','Вернуться в игру');missingMessage=blocked==='campaign-busy'?'Завершите бой в кампании.':'Серверный профиль персонажа пока недоступен.';}
 set(el('hero-summary'),'hidden',!name);
 set(el('hero-summary'),'textContent',name);
 return heroReady;
}
let deferred=[],busy=false,state='',search=false,lastQueue=0,lastStatusMessage=null;
const messages={idle:'Выберите способ подключения.',queued:'Ищем свободного противника…',invited:'Ожидаем друга…',matched:'Бой идёт. Серверный таймер продолжает отсчёт.',finished:'Бой завершён.'};
const errors={maintenance:'Обновляем игру. Новые бои временно недоступны.','invalid-invite':'Приглашение недействительно или истекло.','level-gap':'Разница уровней слишком велика.','no-trusted-profile':'Серверный профиль персонажа пока недоступен.','active-match':'У вас уже есть активный бой.'};
function set(node,key,value){if(node[key]!==value)node[key]=value;}
function render(data){
 const pause=el('hm-break');
 if(pause)pause.hidden=!data.maintenance;
 for(const id of ['queue','invite','accept','rematch'])set(el(id),'disabled',!!data.maintenance);
 if(data.maintenance)search=false;
 if(state==='invited'&&data.state==='idle')expired=true;
 if(data.state!=='idle')expired=false;
 set(el('resume'),'hidden',data.state!=='matched');
 if(data.state==='matched'&&(location.hash!=='#return'||state==='finished'||state==='queued'||state==='invited'||state==='idle'))location.replace('/online/battle.html#hm-arena');
 state=data.state;
 set(login,'hidden',true);
 currentMatch=data.view?.matchId;
 set(again,'hidden',!data.rematchAvailable||!!data.rematch?.mine);
 set(again,'textContent',data.rematch?.opponent?'Принять реванш':'Предложить реванш');
 set(el('leave'),'textContent',state==='finished'?'Выйти из боя':'Отменить ожидание');
 const unavailable=(!heroReady||blocked)&&state==="idle";
 const statusMessage=unavailable?(missingMessage||'Герой временно недоступен.'):state==='finished'&&data.view?.result&&!data.rematch?(data.view.result.winner==='draw'?'Ничья':data.view.result.winner===data.view.you?'Победа':'Поражение'):expired?'Срок приглашения истёк. Создайте новую ссылку.':data.rematch?.mine?'Ждём ответа на предложение реванша…':messages[state]||'Неизвестное состояние сервера.';
 if(statusMessage!==lastStatusMessage){set(el('status'),'textContent',statusMessage);lastStatusMessage=statusMessage;}
 const notice=el('availability');
 if(notice){
  set(notice,'hidden',!unavailable||!availabilityAdvice);
  if(unavailable)set(notice,'textContent',availabilityAdvice);
 }
 set(el('actions'),'hidden',state!=='idle'||!heroReady||!!blocked);
 set(el('accept'),'hidden',state!=='idle'||!heroReady||!!blocked||!/^[a-f0-9]{32}$/.test(code||''));
 set(el('leave'),'hidden',!['queued','invited','finished'].includes(state));
 set(el('linkbox'),'hidden',state!=='invited');
 if(location.hash==='#history' && past && !past.hidden && !past.open){
  history.replaceState(null,'',location.pathname);
  past.open=true;
  past.scrollIntoView({block:'nearest'});
 }
 if(location.hash==='#invite-friend'&&state==='idle'&&heroReady&&!blocked){
  history.replaceState(null,'',location.pathname);
  el('invite').focus();
  el('status').textContent='Нажмите «Пригласить друга», чтобы создать ссылку для друга.';
 }
 if(state==='invited')set(el('link'),'value',api.invitationURL(data.code));
 if(['matched','finished','invited'].includes(state))search=false;
}
async function run(fn,background=false){
 if(busy){if(!background&&fn!==api.status)deferred.push({fn,state,currentMatch});return;}
 busy=true;
 try{
  if(fn===api.status||!heroReady){
   try{await refreshHero();}catch(e){if(e.status===401)throw e;heroReady=false;missingMessage="Сетевой сервер недоступен. Попробуйте позже.";}
   if(fn!==api.status&&!background&&!heroReady){render(await api.status());return;}
  }
  render(await fn());
 }catch(e){
 lastStatusMessage=null;
 if(e.message==='active-match'){try{render(await api.status());return;}catch{}}
 if(e.message==='no-trusted-profile'){heroReady=false;set(el('actions'),'hidden',true);}
 if(e.message==='invalid-invite'){code=null;
  try{sessionStorage.removeItem(inviteKey)}catch{}
  el('accept').hidden=true;
 }
 if(heroReady&&e.status!==401){set(el('status'),'textContent',errors[e.message]||'Восстанавливаем связь…');return;}
 heroReady=false;form.hidden=true;el('hero-summary').hidden=true;el('actions').hidden=true;
 if(e.status===401){
  historyRead++;
  if(el('past')){el('past').hidden=true;el('past').open=false;el('results').replaceChildren();el('availability').hidden=true;}
  if(!challenge)restore();state='';currentMatch=null;expired=false;
  search=false;login.hidden=false;signout.hidden=true;form.hidden=true;heroReady=false;el('hero-summary').hidden=true;el('hero-summary').textContent='';
  for(const id of ['actions','linkbox','leave','rematch','resume'])el(id).hidden=true;
  el('link').value='';
 }
 el('status').textContent=e.status===401?(challenge?'Введите ранее полученный код из письма.':'Войдите по почте, чтобы продолжить.'):errors[e.message]||'Сетевой сервер недоступен. Попробуйте позже.';
 if(e.status!==401){for(const id of ['linkbox','leave','rematch','resume'])el(id).hidden=true;}
 }finally{busy=false;while(deferred.length){const next=deferred.shift();if(next.state===state&&next.currentMatch===currentMatch){run(next.fn);break;}else{set(el('status'),'textContent','Состояние арены изменилось. При необходимости повторите действие.');}}}
}
const past=el('past');
if(past)past.ontoggle=async()=>{
 const seq=++historyRead;
 if(!past.open)return;
 const out=el('results');
 out.textContent='Загрузка…';
 try{
  const {items,totals}=await api.history();
  if(seq!==historyRead||!past.open)return;
  out.textContent='Побед: '+totals.wins+' · Поражений: '+totals.losses+' · Ничьих: '+totals.draws;
  for(const item of items){
   const row=document.createElement('p');
   const opponent=item.opponent;
   const name=typeof opponent?.name==='string'&&opponent.name.trim()||'Соперник';
   const level=Number.isSafeInteger(opponent?.level)?' (ур. '+opponent.level+')':'';
   const reasons={hp:'По здоровью','timeout-limit':'Лимит пропусков хода','invalid-limit':'Лимит недопустимых ходов'};
   const reason=Object.hasOwn(reasons,item.reason)?reasons[item.reason]:null;
   row.textContent=[new Date(item.endedAt).toLocaleString('ru-RU'),({win:'Победа',loss:'Поражение',draw:'Ничья'})[item.result],name+level,reason].filter(Boolean).join(' · ');
   out.append(row);
  }
 }catch{if(seq===historyRead)out.textContent='История временно недоступна.'}
};
window.addEventListener('hashchange',()=>location.reload());
async function queue(){lastQueue=Date.now();return api.queue();}
el('queue').onclick=()=>run(()=>{search=true;return queue()});
el('invite').onclick=()=>{search=false;run(api.invite);};
el('accept').onclick=()=>{search=false;run(async()=>{const result=await api.accept(code);try{sessionStorage.removeItem(inviteKey)}catch{}return result;});};
again.onclick=()=>run(()=>api.rematch(currentMatch));
el('leave').onclick=()=>{search=false;run(async()=>{const data=await api.leave();state='';history.replaceState(null,'',location.pathname);return data;});};
el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('link').value);el('status').textContent='Ссылка скопирована.';}catch{el('link').select();el('status').textContent='Скопируйте выделенную ссылку вручную.';}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy&&form.hidden&&login.hidden)run(api.status,true);});
const sync=()=>{if(!busy&&!document.hidden&&login.hidden)run(api.status,true)};
window.addEventListener('pageshow',e=>{if(e.persisted)sync()});
window.addEventListener('online',sync);
window.addEventListener('focus',sync);
run(api.status,true);
setInterval(()=>{if(document.hidden||busy||!login.hidden||!heroReady&&!form.hidden)return;run(async()=>{const data=await api.status();if(!data.maintenance&&data.state==='queued'&&!search){search=true;lastQueue=0;}if(!data.maintenance&&heroReady&&search&&['idle','queued'].includes(data.state)&&Date.now()-lastQueue>=12000)return queue();return data;},true);},2000);
})();
