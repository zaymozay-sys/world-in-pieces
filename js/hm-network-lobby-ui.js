(function(){
'use strict';
const api=HMNetworkLobby.create(),el=id=>document.getElementById(id);
const code=new URLSearchParams(location.hash.slice(1)).get('invite');
let busy=false,state='',search=false,lastQueue=0;
const messages={idle:'Выберите способ подключения.',queued:'Ищем свободного противника…',invited:'Ожидаем друга…',matched:'Противник найден. Боевой интерфейс ещё не подключён.',finished:'Бой завершён.'};
const errors={'invalid-invite':'Приглашение недействительно или истекло.','level-gap':'Разница уровней слишком велика.','no-trusted-profile':'Серверный профиль персонажа пока недоступен.','active-match':'У вас уже есть активный бой.'};
function render(data){
 state=data.state;
 el('status').textContent=messages[state]||'Неизвестное состояние сервера.';
 el('actions').hidden=state!=='idle';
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
 try{render(await fn());}catch(e){
 search=false;
 el('status').textContent=e.status===401?'Войдите в аккаунт в основной игре и откройте арену снова.':errors[e.message]||'Сетевой сервер недоступен. Попробуйте позже.';
 }finally{busy=false;for(const button of document.querySelectorAll('button'))button.disabled=false;}
}
async function queue(){lastQueue=Date.now();return api.queue();}
el('queue').onclick=()=>{search=true;run(queue);};
el('invite').onclick=()=>{search=false;run(api.invite);};
el('accept').onclick=()=>{search=false;run(()=>api.accept(code));};
el('leave').onclick=()=>{search=false;run(api.leave);};
el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('link').value);el('status').textContent='Ссылка скопирована.';}catch{el('link').select();el('status').textContent='Скопируйте выделенную ссылку вручную.';}};
run(api.status);
setInterval(()=>{if(document.hidden||busy)return;run(async()=>{const data=await api.status();if(search&&['idle','queued'].includes(data.state)&&Date.now()-lastQueue>=12000)return queue();return data;});},2000);
})();
