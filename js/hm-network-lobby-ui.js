(function(){
'use strict';
const api=HMNetworkLobby.create(),el=id=>document.getElementById(id);
const code=new URLSearchParams(location.hash.slice(1)).get('invite');
const login=el('login'),again=el('rematch');
let currentMatch=null,expired=false;
let heroReady=false;
const form=el('hero-create');
async function refreshHero(){
 const data=await api.hero();
 heroReady=!!data.character;
 form.hidden=heroReady;
 el('hero-summary').hidden=!heroReady;
 el('hero-summary').textContent=heroReady?'Герой: '+data.character.profile.name:'';
 return heroReady;
}
let busy=false,state='',search=false,lastQueue=0;
const messages={idle:'Выберите способ подключения.',queued:'Ищем свободного противника…',invited:'Ожидаем друга…',matched:'Бой идёт. Серверный таймер продолжает отсчёт.',finished:'Бой завершён.'};
const errors={'invalid-invite':'Приглашение недействительно или истекло.','level-gap':'Разница уровней слишком велика.','no-trusted-profile':'Серверный профиль персонажа пока недоступен.','active-match':'У вас уже есть активный бой.'};
function render(data){
 if(state==='invited'&&data.state==='idle')expired=true;
 if(data.state!=='idle')expired=false;
 el('resume').hidden=data.state!=='matched';
 if(data.state==='matched'&&(location.hash!=='#return'||state==='finished'||state==='queued'||state==='invited'||state==='idle'))location.replace('/#hm-arena');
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
 try{if(!await refreshHero()){el('actions').hidden=true;el('status').textContent='Создайте сетевого героя.';login.hidden=true;return;}render(await fn());}catch(e){
 heroReady=false;form.hidden=true;el('hero-summary').hidden=true;el('actions').hidden=true;
 if(e.status===401){
  search=false;login.hidden=false;
  for(const id of ['actions','linkbox','leave','rematch','resume'])el(id).hidden=true;
  el('link').value='';
 }
 el('status').textContent=e.status===401?'Войдите в игру в новой вкладке и вернитесь сюда.':errors[e.message]||'Сетевой сервер недоступен. Попробуйте позже.';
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
run(api.status);
setInterval(()=>{if(document.hidden||busy||!heroReady&&!form.hidden)return;run(async()=>{const data=await api.status();if(data.state==='queued'&&!search){search=true;lastQueue=0;}if(search&&['idle','queued'].includes(data.state)&&Date.now()-lastQueue>=12000)return queue();return data;});},2000);
})();
