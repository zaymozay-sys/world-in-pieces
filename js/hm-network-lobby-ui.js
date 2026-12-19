(function(){
'use strict';
const api=HMNetworkLobby.create(),el=id=>document.getElementById(id);
const code=new URLSearchParams(location.hash.slice(1)).get('invite');
const login=el('login'),again=el('rematch');
let currentMatch=null,expired=false;
let heroReady=false,challenge=null;
const signout=el('signout');
async function auth(path,body){
 const r=await fetch('/api/v1/'+path,{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const data=await r.json();
 if(!r.ok)throw Error(data.error||'network');
 return data;
}
function step(value){
 challenge=value;el('email').readOnly=!!value;el('pin').hidden=el('reset').hidden=!value;
 el('code').required=!!value;el('code').value='';
 el('send').textContent=value?'Войти':'Получить код';
}
el('reset').onclick=()=>step(null);
login.onsubmit=async e=>{
 e.preventDefault();if(busy)return;busy=true;login.inert=true;
 try{
  if(!challenge){
   const data=await auth('request',{email:el('email').value.trim()});
   step(data.challenge);el('status').textContent='Введите код из письма.';
  }else{
   await auth('verify',{challenge,code:el('code').value.trim()});
   location.reload();
  }
 }catch(e){el('status').textContent=e.message==='limit'?'Слишком много попыток. Попробуйте позже.':challenge?'Проверьте код или запросите новый.':'Не удалось отправить письмо.';}
 finally{busy=false;login.inert=false;}
};
signout.onclick=async()=>{
 if(busy)return;busy=true;
 try{const {account}=await auth('devices');await auth('revoke',{account,target:'current'});location.reload();}
 catch{el('status').textContent='Не удалось завершить сеанс.';}finally{busy=false;}
};
const form=el('hero-create');
function drawKit({character,loadout}){
 const box=el('inventory');box.replaceChildren();
 if(!character||!loadout)return;
 const {profile:p,revision}=character;
 function row(title){
  const r=document.createElement('p');r.textContent=title+' ';box.append(r);
  return (label,kind,value)=>{
   const b=document.createElement('button');b.textContent=label;r.append(b);
   b.onclick=()=>dispatch(kind,value,title);
  };
 }
 async function dispatch(kind,value,title){
    if(kind==='retreat'&&!confirm('Отступить без награды?'))return;
    if(busy||kind==='sell'&&!confirm('Продать '+title+'?'))return;
    busy=true;let msg='';
    const cmd={kind,value,revision,requestId:crypto.randomUUID()};
    try{await api.action(cmd).catch(e=>{if(e.status)throw e;return api.action(cmd)})}
    catch(e){msg=e.status===409?'Герой занят или уже изменён.':'Проверьте баланс и доступность действия.'}
    finally{busy=false}
    await run(api.status);
    if(msg)el('status').textContent=msg;
 }
 const w=loadout.world;
 if(w?.board){
  el('kit').open=true;
  row(w.enemy+' · Жизнь противника '+w.foe+' · Ваша жизнь '+w.hp);
  row('Выберите два соседних камня.'+(w.lock!=null?' Закрыт столбец '+(w.lock+1):''));
  const grid=document.createElement('div');box.append(grid);
  grid.style.cssText='display:grid;grid-template-columns:repeat(6,1fr);gap:4px;max-width:410px;margin:auto';
  let selected=null;
  w.board.typ.forEach((type,i)=>{
   const b=document.createElement('button');grid.append(b);
   b.style.cssText='padding:0;aspect-ratio:1;margin:0;min-width:0;font-size:19px;color:white;background:'+['#174d9d','#a62736','#116749','#272230'][type];
   b.textContent=['◆','●','✦','⬟'][type]+(w.board.val[i]>1?w.board.val[i]:'');
   b.onclick=()=>{
    if(busy)return;
    const prev=selected;
    if(prev!==null)grid.children[prev].style.outline='';
    selected=null;
    if(prev===i)return;
    const move=w.moves.find(v=>v===prev+':'+i||v===i+':'+prev);
    if(move){dispatch('move',move);return}
    selected=i;b.style.outline='3px solid #ffc759';
   };
  });
  row('')('Отступить','retreat','yes');return;
 }
 if(w){
  if(w.last)row(w.last);
  const hunt=row('Охота · уровень '+loadout.level);
  for(const m of w.monsters)hunt(m.name,'hunt',m.id);
  const quests=document.createElement('details'),title=document.createElement('summary');
  title.textContent='Задания';quests.append(title);box.append(quests);
  for(const q of w.quests){
   const add=row(q.title+' · '+Math.min(q.count,q.goal)+' / '+q.goal+' · '+q.reward);
   quests.append(box.lastChild);
   if(q.action)add(q.action==='claim'?'Получить награду':'Принять',q.action,q.id);
  }
 }
 for(const i of loadout.items){
  const on=Object.values(p.loadout).includes(i.uid),fav=p.favoriteItems.includes(i.uid);
  const add=row(i.name+' · '+i.tier);
  add(on?'Снять':'Надеть',on?'unequip':'equip',on?Object.keys(p.loadout).find(k=>p.loadout[k]===i.uid):i.uid);
  add(fav?'★':'☆','favorite',i.uid);
  if(i.repair)add('Ремонт · '+i.repair,'repair',i.uid);
  if(!on&&!fav)add('Продать','sell',i.uid);
 }
 const spell=row('Магия');
 for(const s of loadout.unlocked)spell((loadout.spells.includes(s)?'✓ ':'')+s,'spell',s);
 row('Лавка');
 for(const i of loadout.catalog)row(i.name+' · '+i.tier)('Купить за '+i.price,'buy',i.value);
}
async function refreshHero(){
 const response=await fetch('/qa/hm/hero',{cache:'no-store',headers:{'x-hm-loadout':'1'}});
 const data=await response.json();
 if(!response.ok)throw Object.assign(Error(data.reason),{status:response.status});
 drawKit(data);
 for(const id of ['queue','invite','accept'])el(id).style.display=data.loadout?.world?.board?'none':'';
 signout.hidden=false;login.hidden=true;heroReady=!!data.character;
 form.hidden=heroReady;
 el('hero-summary').hidden=!heroReady;
 el('hero-summary').textContent=heroReady?data.character.profile.name+' · Опыт '+data.character.profile.xp+' · Монеты '+data.character.profile.coins:'';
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
 try{if((!heroReady||fn===api.status)&&!await refreshHero()){el('actions').hidden=true;el('status').textContent='Создайте сетевого героя.';login.hidden=true;return;}render(await fn());}catch(e){
 heroReady=false;form.hidden=true;el('hero-summary').hidden=true;el('actions').hidden=true;
 if(e.status===401){
  search=false;login.hidden=false;signout.hidden=true;form.hidden=true;heroReady=false;el('hero-summary').hidden=true;el('hero-summary').textContent='';
  for(const id of ['actions','linkbox','leave','rematch','resume'])el(id).hidden=true;
  el('link').value='';
 }
 el('status').textContent=e.status===401?'Войдите по почте, чтобы продолжить.':errors[e.message]||'Сетевой сервер недоступен. Попробуйте позже.';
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
setInterval(()=>{if((state==="idle"&&el("kit").open)||document.hidden||busy||!login.hidden||!heroReady&&!form.hidden)return;run(async()=>{const data=await api.status();if(data.state==='queued'&&!search){search=true;lastQueue=0;}if(search&&['idle','queued'].includes(data.state)&&Date.now()-lastQueue>=12000)return queue();return data;});},2000);
})();
