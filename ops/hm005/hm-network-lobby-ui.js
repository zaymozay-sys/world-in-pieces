(function(){
'use strict';
const api=HMNetworkLobby.create(),account=HMAccountClient.create(),el=id=>document.getElementById(id);
const code=new URLSearchParams(location.hash.slice(1)).get('invite');
const login=el('login'),again=el('rematch');
let currentMatch=null,expired=false;
let heroReady=false,challenge=null,consentVersion=null;
const signout=el('signout');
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
el('reset').onclick=()=>step(null);
login.onsubmit=async e=>{
 e.preventDefault();if(busy)return;busy=true;login.inert=true;
 try{
  if(!consentVersion)await refreshConsent();
  if(!challenge){
   const data=await account.request(el('email').value.trim());
   if(typeof data.challenge!=='string'||!data.challenge)throw Error('network');
   step(data.challenge);el('status').textContent='Введите код из письма.';el('code').focus();
  }else{
   if(consentVersion&&!el('consent').checked){el('status').textContent=HMAccountClient.mapError({code:'consent_required'},{stage:'verify'});return;}
   const consent=consentVersion?HMAccountClient.consentPayload(consentVersion,true):undefined;
   await account.verify(challenge,el('code').value.trim(),consent);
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
 try{await account.logout();location.reload();}
 catch(e){
  if(e.status===401){location.reload();return;}
  el('status').textContent=HMAccountClient.mapError(e,{stage:'verify'});
 }finally{busy=false;}
};
const form=el('hero-create');
async function refreshHero(){
 const data=await api.hero();
 if(location.hash==='#start'){location.replace('/online/');return false}
 signout.hidden=false;login.hidden=true;heroReady=!!data.character;
 form.hidden=true;
 el('hero-summary').hidden=!heroReady;
 el('hero-summary').textContent=heroReady?data.character.profile.name:'';
 return heroReady;
}
let busy=false,state='',search=false,lastQueue=0;
const messages={idle:'Выберите способ подключения.',queued:'Ищем свободного противника…',invited:'Ожидаем друга…',matched:'Бой идёт. Серверный таймер продолжает отсчёт.',finished:'Бой завершён.'};
const errors={'invalid-invite':'Приглашение недействительно или истекло.','level-gap':'Разница уровней слишком велика.','no-trusted-profile':'Серверный профиль персонажа пока недоступен.','active-match':'У вас уже есть активный бой.'};
function render(data){
 if(state==='invited'&&data.state==='idle')expired=true;
 if(data.state!=='idle')expired=false;
 el('resume').hidden=data.state!=='matched';
 if(data.state==='matched'&&(location.hash!=='#return'||state==='finished'||state==='queued'||state==='invited'||state==='idle'))location.replace('/online/battle.html#hm-arena');
 state=data.state;
 login.hidden=true;
 currentMatch=data.view?.matchId;
 again.hidden=!data.rematchAvailable||!!data.rematch?.mine;
 again.textContent=data.rematch?.opponent?'Принять реванш':'Предложить реванш';
 el('leave').textContent=state==='finished'?'Выйти из боя':'Отменить ожидание';
 el('status').textContent=expired?'Срок приглашения истёк. Создайте новую ссылку.':data.rematch?.mine?'Ждём ответа на предложение реванша…':messages[state]||'Неизвестное состояние сервера.';
 el('actions').hidden=state!=='idle'||!heroReady;
 el('accept').hidden=!/^[a-f0-9]{32}$/.test(code||'');
 el('leave').hidden=!['queued','invited','finished'].includes(state);
 el('linkbox').hidden=state!=='invited';
 if(state==='invited')el('link').value=api.invitationURL(data.code);
 if(['matched','finished','invited'].includes(state))search=false;
}
async function run(fn){
 if(busy)return;
 busy=true;
 for(const button of document.querySelectorAll('button'))button.disabled=true;
 try{if((!heroReady||fn===api.status)&&!await refreshHero()){el('actions').hidden=true;el('status').textContent='Вернитесь в игру, создайте персонажа и дождитесь сохранения.';login.hidden=true;return;}render(await fn());}catch(e){
 heroReady=false;form.hidden=true;el('hero-summary').hidden=true;el('actions').hidden=true;
 if(e.status===401){
  step(null);state='';currentMatch=null;expired=false;
  search=false;login.hidden=false;signout.hidden=true;form.hidden=true;heroReady=false;el('hero-summary').hidden=true;el('hero-summary').textContent='';
  for(const id of ['actions','linkbox','leave','rematch','resume'])el(id).hidden=true;
  el('link').value='';
 }
 el('status').textContent=e.status===401?'Войдите по почте, чтобы продолжить.':errors[e.message]||'Сетевой сервер недоступен. Попробуйте позже.';
 if(e.status!==401){for(const id of ['linkbox','leave','rematch','resume'])el(id).hidden=true;}
 }finally{busy=false;for(const button of document.querySelectorAll('button'))button.disabled=false;}
}
async function queue(){lastQueue=Date.now();return api.queue();}
el('queue').onclick=()=>{search=true;run(queue);};
el('invite').onclick=()=>{search=false;run(api.invite);};
el('accept').onclick=()=>{search=false;run(()=>api.accept(code));};
again.onclick=()=>run(()=>api.rematch(currentMatch));
el('leave').onclick=()=>{search=false;run(async()=>{const data=await api.leave();state='';history.replaceState(null,'',location.pathname);return data;});};
el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('link').value);el('status').textContent='Ссылка скопирована.';}catch{el('link').select();el('status').textContent='Скопируйте выделенную ссылку вручную.';}};
form.onsubmit=async event=>{event.preventDefault();if(busy)return;busy=true;const button=form.querySelector('button');button.disabled=true;try{await api.createHero(Object.fromEntries(new FormData(form)));}catch(e){el('status').textContent=e.message==='invalid-hero'?'Проверьте имя героя.':'Не удалось создать героя.';return;}finally{busy=false;button.disabled=false;}run(api.status);};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy&&form.hidden&&login.hidden)run(api.status);});
const sync=()=>{if(!busy&&!document.hidden)run(api.status)};
window.addEventListener('pageshow',e=>{if(e.persisted)sync()});
window.addEventListener('online',sync);
window.addEventListener('focus',sync);
run(api.status);
setInterval(()=>{if(document.hidden||busy||!login.hidden||!heroReady&&!form.hidden)return;run(async()=>{const data=await api.status();if(data.state==='queued'&&!search){search=true;lastQueue=0;}if(search&&['idle','queued'].includes(data.state)&&Date.now()-lastQueue>=12000)return queue();return data;});},2000);
})();

