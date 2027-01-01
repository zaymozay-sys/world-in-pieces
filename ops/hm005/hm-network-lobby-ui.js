(function(){
'use strict';
if(typeof location!=='undefined'&&location.pathname!=='/online/arena.html'){location.replace('/online/arena.html'+location.hash);return;}
const api=HMNetworkLobby.create(),account=HMAccountClient.create(),el=id=>document.getElementById(id);
const film=window.HMChronicle&&el('chronicle');
let generation=0,playingFilm,pollFilm;
function clearFilm(){
 generation++;clearTimeout(pollFilm);playingFilm?.stop();
 el('film-host').replaceChildren();el('film-list').replaceChildren();el('film-note').textContent='';
 return generation;
}
async function openReplay(number){
 if(!/^\d{1,12}$/.test(String(number))||!Number(number))return;
 number=String(Number(number));
 window.HMBanners?.switchPage('chronicle');
 const seq=clearFilm(),note=el('film-note');
 film.open=true;el('film-number').value=number;film.scrollIntoView({block:'start'});
 note.textContent='Загрузка…';
 try{
  const data=await api.social('replay',number.padStart(12,'0'));
  if(seq!==generation)return;
  playingFilm=window.HMChronicle.player(el('film-host'),data);
  note.textContent=data.public?'':'Закрытая запись для участников.';
  if(data.public){
   const url=location.origin+location.pathname+'#replay='+number;
   const copy=window.HMChronicle.button(note,'Копировать ссылку',async()=>{
    try{await navigator.clipboard.writeText(url);copy.textContent='Ссылка скопирована';}
    catch{copy.textContent=url;copy.style.userSelect='text';copy.style.overflowWrap='anywhere';}
   });
  }
 }catch{if(seq===generation)note.textContent='Запись недоступна. Проверьте номер и права доступа.'}
}
function watchRoom(room){
 const seq=clearFilm(),note=el('film-note');
 let cursor=-1;
 note.textContent='Трансляция с задержкой 60 секунд';
 async function poll(){
  if(seq!==generation)return;
  if(!document.hidden)try{
   const {steps}=await api.social('watch',room.token+':'+cursor);
   if(seq!==generation)return;
   if(steps.length){
    const last=steps.at(-1);
    if(cursor<0)playingFilm=window.HMChronicle.player(el('film-host'),{steps,live:true});
    else playingFilm.append(steps);
    cursor=last.rev;
    if(last.detail.result){note.textContent='Бой завершён';return}
   }
   note.textContent='Трансляция с задержкой 60 секунд';
  }catch(e){
   if(seq!==generation)return;
   if(cursor<0||[401,403,404].includes(e.status)){note.textContent='Трансляция недоступна.';return}
   note.textContent='Восстанавливаем связь…';
  }
  pollFilm=setTimeout(poll,4000);
 }
 poll();
}
if(film){
 film.ontoggle=()=>{if(!film.open)clearFilm()};
 window.addEventListener('pagehide',clearFilm);
 el('film-search').onsubmit=e=>{e.preventDefault();openReplay(el('film-number').value)};
 el('film-live').onclick=async()=>{
  const seq=clearFilm(),note=el('film-note');
  note.textContent='Поиск…';
  try{
   const {rooms}=await api.social('broadcasts');
   if(seq!==generation)return;
   note.textContent=rooms.length?'Выберите бой':'Сейчас нет открытых трансляций.';
   for(const r of rooms)window.HMChronicle.button(el('film-list'),r.first+' — '+r.second+' · зрителей '+(r.viewers||0),()=>watchRoom(r));
  }catch{if(seq===generation)note.textContent='Не удалось получить список боёв.'}
 };
}
function league(elo){
 const names=['Странник','Ратник','Воин','Ветеран','Мастер','Магистр','Чемпион','Властитель','Легенда','Бессмертный'];
 return names[Math.min(9,Math.max(0,Math.floor(elo/200)-3))];
}
const serverClock=()=>api.now?.()??Date.now();
function crest(elo){
 const n=Math.min(9,Math.max(0,Math.floor(elo/200)-3));
 if(window.HMBanners)return window.HMBanners.art(n,50);
 const icon=document.createElement('i');
 icon.className='crest';icon.style.backgroundPosition=(n%5*25)+'% '+(n>=5?100:0)+'%';
 icon.setAttribute('aria-hidden','true');return icon;
}
let lastHonor;
function fighter(area,d){
 const {elo,records:r}=d;
 if(!Number.isInteger(elo))return;
 const box=document.createElement('section'),info=document.createElement('div'),title=document.createElement('strong');
 box.className='fighter';title.textContent=league(elo)+' · '+elo;
 info.append(title,el('hero-summary')?.textContent||'Герой');
 const next=Math.max(800,Math.floor(elo/200)*200+200);
 if(elo<2400){
  const bar=document.createElement('progress');
  bar.max=next===800?800:200;bar.value=Math.max(0,bar.max-next+elo);
  bar.setAttribute('aria-label','Прогресс до следующей лиги');
  info.append(bar,'До лиги «'+league(next)+'» — '+(next-elo));
 }else info.append(document.createElement('br'),'Высшая лига');
 box.append(crest(elo),info);area.prepend(box);
 if(!r)return;
 const stats=document.createElement('div');
 stats.className='records';
 for(const [label,value] of [['Пик рейтинга',r.peak],['Побед подряд',r.streak],['Лучший рост','+'+r.best]]){
  const cell=document.createElement('span'),number=document.createElement('b');
  number.textContent=value;cell.append(number,label);stats.append(cell);
 }
 box.after(stats);
 const m=r.latest;
 if(!m||m.gain<=0||league(m.elo)===league(m.elo-m.gain)||lastHonor===m.id)return;
 const key='hm-honor-'+m.id;
 try{if(localStorage.getItem(key))return;localStorage.setItem(key,'1')}catch{}
 lastHonor=m.id;
 const note=document.createElement('div');note.className='promotion';note.setAttribute('role','status');
 note.textContent='✦ Повышение! Новая лига — '+league(m.elo)+' ✦';box.before(note);
}
function standings(list,players,monthly){
 list.replaceChildren();
 if(!players.length)list.textContent='Пока нет зачётных боёв.';
 for(const [i,p] of players.entries()){
  const row=document.createElement('li'),place=p.place||i+1;
  if(p.me)row.className='me';
  const icon=document.createElement('i');
  if(place<=3){
   icon.className='cup '+['gold','silver','bronze'][place-1];
   icon.setAttribute('aria-label','Кубок за '+place+' место');icon.setAttribute('role','img');
  }else icon.hidden=true;
  row.append(icon);window.HMFaces?.badge(row,p.face);
  if(!monthly)row.append(crest(p.elo));
  const text=document.createElement('span'),name=document.createElement('b');
  name.textContent=place+'. '+(p.name||'Герой')+(p.me?' (вы)':'');
  if(monthly&&p.active){
   if(p.movement!=null)name.textContent+=' · '+(p.movement>0?'↑':p.movement<0?'↓':'—')+(Math.abs(p.movement)||'');
   if(p.gap!=null)name.textContent+=p.gap?' · отрыв '+p.gap:' · поровну';
  }
  const score=monthly?(p.gain>0?'+':'')+p.gain+' за месяц':p.elo+' · '+league(p.elo);
  text.append(name,score+' · побед '+p.wins+' из '+p.played);row.append(text);list.append(row);
 }
}

let readingHall=false;
let ownPortrait;
function showHall(rows,me){
 const list=el('hall-list');
 if(!list)return;
 list.replaceChildren();
 if(!rows.length)list.textContent='Открытых вызовов пока нет.';
 for(const r of rows){
  const card=document.createElement('article'),button=document.createElement('button');
  card.textContent=[r.name||'Игрок','Ур. '+r.level,({human:'Люди',elf:'Эльфы',dwarf:'Гномы',lizard:'Ящеры'})[r.faction]||r.faction,'Встреч: '+r.meetings].filter(Boolean).join(' · ');
  button.textContent='Выбрать соперника';
  button.disabled=el('queue').disabled;
  button.onclick=()=>{if(state==='idle')run(()=>api.queue({pick:r.ticket}))};
  if(window.HMCall){
   const {add,jewel}=window.HMCall;
   if(Number.isInteger(r.banner))card.prepend(window.HMBanners.flag(r.banner));
   const compare=add(card,'details',null,'call-box');
   add(compare,'summary','Сравнить · '+league(r.elo)+' · '+r.elo);
   const pair=add(compare,'div',null,'call-pair');
   for(const [label,score,person] of [[el('hero-summary').textContent,me.elo,ownPortrait&&{...ownPortrait,winter:me.winter,face:me.face}],[r.name+' · ур. '+r.level,r.elo,r]]){
    const col=add(pair,'div');
    if(['elf','human','dwarf','lizard'].includes(person?.faction)){
     const face=add(col,'img',null,'call-face');face.alt='';
     if(window.HMFaces?.valid(person.face))HMFaces.decorate(face,person.face);
     else if(person.winter===true&&person.faction==='human'&&['m','f'].includes(person.gender)){
      face.style.objectFit='cover';face.style.objectPosition=person.gender==='m'?'right center':'left center';
      face.src='/online/knights349.webp';
     }else face.src='/art/map/hero-'+person.faction+'-'+(person.gender==='f'?'f':'m')+'.webp';
    }
    add(col,'span',label);
    col.append(jewel(Math.min(9,Math.max(0,Math.floor(score/200)-3))));
    add(col,'div',league(score)+' · '+score);
   }
   add(compare,'div','Встреч: '+r.meetings);
  }
  card.append(button);list.append(card);
 }
}
if(el('hall')){
 el('hall').ontoggle=()=>{if(el('hall').open)overview()};
 el('reload-hall').onclick=()=>overview();
 el('publish').onclick=()=>{if(state==='idle')run(()=>api.queue({publish:true}))};
}
let queueSince=0,elapsed,offer=null,offerEnd=0;
const panel=el('ready-panel'),vibrate=el('arena-vibrate');
if(vibrate&&globalThis.navigator?.vibrate){
 vibrate.parentElement.hidden=false;
 try{vibrate.checked=localStorage.getItem('hm-vibration')==='1';}catch{}
 vibrate.onchange=()=>{try{localStorage.setItem('hm-vibration',vibrate.checked?'1':'0');}catch{}
  if(vibrate.checked)navigator.vibrate(50);};
}
if(panel){
 const consent=document.createElement('label'),watch=document.createElement('input');
 watch.type='checkbox';watch.style.cssText='width:24px;height:24px;vertical-align:middle';
 consent.style.cssText='display:block;min-height:44px;font-size:14px;cursor:pointer';
 consent.append(watch,' Разрешить зрителей на этот бой · задержка 60 секунд');
 el('ready').before(consent);
 el('ready').onclick=()=>{const id=offer;if(id)run(()=>api.queue({ready:id,...(watch.checked?{allowWatch:true}:{})}));};
 panel.syncWatch=next=>{
  if(watch.dataset.offer!==next){watch.checked=false;watch.dataset.offer=next}
  consent.hidden=!next;consent.style.display=next?'block':'none';
 };
 el('map-search').onclick=()=>{if(state==='queued'&&!offer)location.assign('/online/#arena-search');};
}
async function overview(){
 const area=el('overview');
 if(readingHall||!area||document.hidden||!login.hidden||!heroReady||state!=='idle')return;
 try{
  readingHall=true;
  const d=await api.social('overview',ownPortrait?.level);
  if(!login.hidden||state!=='idle'||!Number.isInteger(d.online))return;
  area.textContent='В сети: '+d.online+' · В поиске: '+d.waiting+' · Боёв: '+d.battles+' · Мои победы: '+d.wins+' из '+d.played;
  if(area.replaceChildren){
   const strip=document.createElement('div');strip.className='arena-counts';
   for(const [label,n] of [['В сети',d.online],['В поиске',d.waiting],['Боёв',d.battles]]){
    const cell=document.createElement('span'),value=document.createElement('b');
    value.textContent=n;cell.append(value,label);strip.append(cell);
   }
   area.replaceChildren(strip,'Мои победы: '+d.wins+' из '+d.played);
  }
  fighter(area,d);
  if(Number.isInteger(d.wait_seconds))area.append(document.createElement('br'),'Среднее ожидание по последним боям · '+d.wait_seconds+' с');
  if(d.trend?.length>1){
   const values=d.trend.slice().reverse(),low=Math.min(...values),high=Math.max(...values);
   const plot=document.createElementNS('http://www.w3.org/2000/svg','svg');
   plot.setAttribute('viewBox','0 0 300 54');plot.style.cssText='width:100%;max-height:72px;display:block';
   const line=document.createElementNS(plot.namespaceURI,'polyline');
   line.setAttribute('points',values.map((v,i)=>(4+292*i/(values.length-1))+','+(high===low?27:49-44*(v-low)/(high-low))).join(' '));
   line.setAttribute('stroke','#efc276');line.setAttribute('stroke-width',3);line.setAttribute('fill','none');
   plot.append(line);area.append(document.createElement('br'),'Рейтинг за '+values.length+' боёв · '+values[0]+' → '+values.at(-1),plot);
  }
  if(d.friends_rank?.length){
   const details=document.createElement('details'),title=document.createElement('summary');
   title.textContent='Рейтинг друзей';details.append(title);
   d.friends_rank.forEach((p,i)=>details.append(document.createElement('br'),(i+1)+'. '+p.name+' · '+p.elo));
   area.append(details);
  }
  window.HMBanners?.update(d);
  area.hidden=false;showHall(d.hall||[],d);
 }catch{area.hidden=true;if(el('hall-list'))el('hall-list').textContent='Нет связи. Обновите список.'}finally{readingHall=false}
}
setInterval(overview,30000);
function showElapsed(){
 if(!queueSince){if(elapsed)elapsed.hidden=true;return;}
 if(offer){if(elapsed)elapsed.hidden=true;return;}
 if(!elapsed){elapsed=document.createElement("p");elapsed.id="queue-clock";el("status").after(elapsed);}
 elapsed.hidden=false;
 const s=Math.max(0,Math.floor((serverClock()-queueSince)/1000));
 elapsed.textContent="Время поиска "+Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
}
setInterval(()=>{if(queueSince&&!document.hidden){showElapsed();if(offer&&panel&&!el('ready').hidden)el('ready').textContent='Принять бой · '+Math.max(0,Math.ceil((offerEnd-serverClock())/1000))+' с'}},1000);
let referral=new URLSearchParams(location.hash.slice(1)).get('ref');
try{
 if(/^[a-f0-9]{16}$/.test(referral||''))sessionStorage.setItem('hm-referral',referral);
 else referral=sessionStorage.getItem('hm-referral');
}catch{}
let showFriends=location.hash==='#friends'||!!referral;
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
const savedKey='hm-approved-emails',rememberEmail=document.createElement('input');
function emails(){
 try{const v=JSON.parse(localStorage.getItem(savedKey));return Array.isArray(v)?v.filter(x=>typeof x==='string').slice(0,5):[]}catch{return []}
}
if(el('email')?.parentElement&&typeof document.createElement==='function'){
 const field=el('email'),label=document.createElement('label'),choices=document.createElement('datalist');
 rememberEmail.type='checkbox';label.append(rememberEmail,' Запомнить почту на этом устройстве');
 choices.id='known-emails';field.setAttribute('list',choices.id);
 for(const address of emails()){const option=document.createElement('option');option.value=address;choices.append(option)}
 const forget=document.createElement('button');forget.type='button';forget.textContent='Забыть сохранённые адреса';forget.hidden=!choices.children.length;
 forget.onclick=()=>{try{localStorage.removeItem(savedKey);choices.replaceChildren();forget.hidden=true}catch{}};
 (field.closest('label')||field).after(choices,label,forget);
}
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
   if(rememberEmail.checked)try{localStorage.setItem(savedKey,JSON.stringify([...new Set([el('email').value.trim(),...emails()])].slice(0,5)))}catch{}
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
 const profile=data.character?.profile;ownPortrait=profile;
 if(profile&&el('hall'))window.HMFaces?.mount(el('hall'),api);
 if(window.HMCall&&el('hall')){
  let hub=el('call-hub');
  if(!hub){
   hub=document.createElement('div');hub.id='call-hub';el('hall').after(hub);
   window.HMCall.career(hub,api);window.HMCall.settings(hub);
  }
  hub.hidden=!profile;
 }
 const nation=({human:'Люди',elf:'Эльфы',dwarf:'Гномы',lizard:'Ящеры'})[profile?.faction];
 let name=profile?.name||'';
 if(profile?.level&&nation)name+=' · '+nation+' · ур. '+profile.level;
 if(!data.character){
  const cloud=await fetch('/api/v1/save',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!cloud.ok)throw Object.assign(Error('cloud-unavailable'),{status:cloud.status});
  const payload=await cloud.json();
  if(payload.save===null){
   if(referral)try{sessionStorage.setItem('hm-new-referral','1');}catch{}
   availabilityAdvice='';missingMessage='У этого аккаунта ещё нет сохранённого героя. Откройте игру и создайте персонажа.';if(referral)missingMessage+=' После создания героя вернём вас на Арену за подарком.';
   set(returnLink,'textContent','Открыть игру и создать героя');}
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
 if(heroReady)window.HMBanners?.mount(api,profile,openReplay);
 return heroReady;
}
let deferred=[],busy=false,state='',search=false,lastQueue=0,lastStatusMessage=null;
const messages={idle:'Выберите способ подключения.',queued:'Ищем свободного противника…',invited:'Ожидаем друга…',matched:'Бой идёт. Серверный таймер продолжает отсчёт.',finished:'Бой завершён.'};
const errors={maintenance:'Обновляем игру. Новые бои временно недоступны.','invalid-invite':'Приглашение недействительно или истекло.','level-gap':'Разница уровней слишком велика.','no-trusted-profile':'Серверный профиль персонажа пока недоступен.','active-match':'У вас уже есть активный бой.'};
function set(node,key,value){if(node&&node[key]!==value)node[key]=value;}
function render(data){
 if(state!==data.state&&(data.state==='queued'||data.state==='invited'))window.HMBanners?.switchPage('duel',false);
 if(film){
  film.hidden=!heroReady;
  const link=/^#replay=(\d{1,12})$/.exec(location.hash);
  if(heroReady&&link){history.replaceState(null,'',location.pathname);openReplay(link[1]);}
  if(!heroReady&&film.open)film.open=false;
 }
 if(el('leaders'))el('leaders').hidden=!heroReady;
 if(el('friends')){
  el('friends').hidden=!heroReady;
  if(heroReady&&showFriends){
   showFriends=false;el('friends').open=true;
   el('friends').scrollIntoView?.({block:'nearest'});
   if(location.hash==='#friends')history.replaceState(null,'',location.pathname);
  }
 }
 const pause=el('hm-break');
 if(pause)pause.hidden=!data.maintenance;
 if(el('quality')&&api.latency?.()!=null)el('quality').textContent='Ответ сервера: '+api.latency()+' мс'+(api.latency()>1200?' · Медленная связь':'');
 for(const id of ['queue','publish','invite','accept','rematch'])set(el(id),'disabled',!!data.maintenance);
 if(data.maintenance)search=false;
 if(state==='invited'&&data.state==='idle')expired=true;
 if(data.state!=='idle')expired=false;
 set(el('resume'),'hidden',data.state!=='matched');
 if(data.state==='matched'&&(location.hash!=='#return'||state==='finished'||state==='queued'||state==='invited'||state==='idle'))location.replace('/online/battle.html#hm-arena');
 if(data.state==='queued' && state!=='queued') queueSince=data.since||Date.now();
 if(data.offer&&data.offer!==offer)window.HMBanners?.switchPage('duel',false);
 if(data.offer&&data.offer!==offer&&vibrate?.checked)navigator.vibrate?.([70,50,70]);
 const was=state;
 state=data.state;
 offer=data.offer||null;
 if(offer||state==='idle')search=false;
 if(panel){
  panel.hidden=state!=='queued'||!!data.maintenance;
  panel.syncWatch(offer&&!data.accepted?offer:'');
  el('ready').hidden=!offer||!!data.accepted;
  el('map-search').hidden=!!offer;
  el('offer-label').textContent=offer?(data.accepted?'Ожидаем подтверждения соперника':'Соперник найден! Подтвердите готовность.'):'Разница до 5 уровней · старт после согласия обоих.';
  if(offer&&data.preview)el('offer-label').textContent=data.preview.name+' · ур. '+data.preview.level+' · '+el('offer-label').textContent;
  offerEnd=offer?data.expiresAt:0;
  if(offer&&!data.accepted)el('ready').textContent='Принять бой · '+Math.max(0,Math.ceil((offerEnd-serverClock())/1000))+' с';
 }
 if(el('overview')&&state!=='idle')el('overview').hidden=true;
 if(state==='idle'&&was!=='idle')Promise.resolve().then(overview);
 if(state!=='queued')queueSince=0;
 showElapsed();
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
 set(el('linkbox'),'hidden',state!=='invited'||!!data.direct);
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
 if(state==='invited'&&data.direct)set(el('status'),'textContent','Вызов отправлен другу. Ждём ответа…');
 if(state==='invited'&&!data.direct){
  set(el('link'),'value',api.invitationURL(data.code));
  if(was!=='invited')el('linkbox').scrollIntoView?.({block:'nearest'});
 }else set(el('link'),'value','');
 if(panel&&offer&&!data.accepted&&panel.dataset&&panel.dataset.offer!==String(offer)){
  panel.dataset.offer=String(offer);
  panel.scrollIntoView?.({block:'nearest'});
 }
 if(panel?.dataset&&!offer)delete panel.dataset.offer;
 if(['matched','finished','invited'].includes(state))search=false;
}
async function run(fn,background=false){
 if(busy){if(!background&&fn!==api.status&&!deferred.length)deferred.push({fn,state,currentMatch});return;}
 busy=true;
 try{
  if(fn===api.status||!heroReady){
   try{await refreshHero();}catch(e){if(e.status===401)throw e;heroReady=false;missingMessage="Сетевой сервер недоступен. Попробуйте позже.";}
   if(fn!==api.status&&!background&&!heroReady){render(await api.status());return;}
  }
  render(await fn());
 }catch(e){
 lastStatusMessage=null;
 if(e.message==='active-match'||e.message==='offer-expired'){try{render(await api.status());if(e.message==='offer-expired'){el('status').textContent='Вызов истёк или соперник недоступен. Проверьте разницу уровней.';overview()}return;}catch{}}
 if(e.message==='no-trusted-profile'){heroReady=false;set(el('actions'),'hidden',true);}
 if(e.message==='invalid-invite'){code=null;
  try{sessionStorage.removeItem(inviteKey)}catch{}
  el('accept').hidden=true;
 }
 if(heroReady&&e.status!==401){set(el('status'),'textContent',errors[e.message]||'Восстанавливаем связь…');return;}
 heroReady=false;form.hidden=true;el('hero-summary').hidden=true;el('actions').hidden=true;
 if(e.status===401){
  if(film){film.hidden=true;film.open=false;clearFilm();}
  if(el('leaders')){el('leaders').hidden=true;el('leaders').open=false;}
  if(el('friends')){el('ref-link').value='';el('friends').hidden=true;el('friends').open=false;el('contacts').replaceChildren();el('my-code').textContent='';}
  document.getElementById('face-closet')?.remove();
  historyRead++;
  if(el('past')){el('past').hidden=true;el('past').open=false;el('results').replaceChildren();el('availability').hidden=true;}
  if(!challenge)restore();state='';currentMatch=null;expired=false;
  window.HMBanners?.reset();el('call-hub')?.remove();
  search=false;login.hidden=false;signout.hidden=true;form.hidden=true;heroReady=false;el('hero-summary').hidden=true;el('hero-summary').textContent='';
  for(const id of ['actions','linkbox','leave','rematch','resume'])el(id).hidden=true;
  el('link').value='';
 }
 el('status').textContent=e.status===401?(challenge?'Введите ранее полученный код из письма.':'Войдите по почте, чтобы продолжить.'):errors[e.message]||'Сетевой сервер недоступен. Попробуйте позже.';
 if(panel)panel.hidden=true;
 if(el('overview'))el('overview').hidden=true;
 if(e.status!==401){for(const id of ['linkbox','leave','rematch','resume'])el(id).hidden=true;}
 }finally{busy=false;while(deferred.length){const next=deferred.shift();if(next.state===state&&next.currentMatch===currentMatch){run(next.fn);break;}else{set(el('status'),'textContent','Состояние арены изменилось. При необходимости повторите действие.');}}}
}
// Poll only while the panel is open. Never render untrusted names as markup.
const leaders=el('leaders');
if(leaders)leaders.ontoggle=async()=>{
 if(!leaders.open)return;
 const list=el('ranking');list.textContent='Загрузка…';
 for(const id of ['monthly','podiums'])el(id).replaceChildren();
 try{
  const data=await api.social('leaders');
  standings(list,data.leaders,false);
  standings(el('monthly'),data.season||[],true);
  const archive=el('podiums');archive.replaceChildren();
  if(!data.archive?.length)archive.textContent='Первый сезон ещё не завершён.';
  for(const month of new Set((data.archive||[]).map(x=>x.season))){
   const heading=document.createElement('h3'),board=document.createElement('ol');
   heading.textContent=month;standings(board,data.archive.filter(x=>x.season===month),true);
   archive.append(heading,board);
  }
 }catch{list.textContent='Рейтинг временно недоступен.';}
};
const friends=el('friends');
if(friends){
 const controls=el('brotherhood');
 if(controls)window.HMBrotherhood?.controls(controls,api);
 let loading=false,epoch=0,signature='',claiming=false,attempted=false;
 const note=el('friend-note'),list=el('contacts');
 const captions={request:'Заявка отправлена',accept:'Теперь вы друзья',remove:'Список обновлён',decline:'Вызов отклонён',challenge:'Вызов действует пять минут'};
 const failures={quiet:'Сейчас соперник не принимает приглашения.','invalid-contact':'Проверьте код друга и обновите список.','contact-limit':'Достигнут лимит друзей и заявок.','already-waiting':'Сначала завершите поиск или отмените приглашение.'};
 function draw(data){
  el('my-code').textContent=data.code;
  el('ref-link').value=location.origin+location.pathname+'#ref='+data.code;
  el('gift-info').textContent=data.gift===10000?'Приглашённый получает 1 золотой один раз на аккаунт.':data.gift?'Подарок приглашённому в медных монетах — '+data.gift+'. Один раз на аккаунт.':'';
  const ref=referral;
  const gift=el('gift');
  gift.hidden=!data.gift||ref===data.code||!(/^[a-f0-9]{16}$/).test(ref||'');
  gift.disabled=claiming||state!=='idle'||!el('hm-break').hidden;
  gift.onclick=async()=>{
   if(claiming||gift.disabled||gift.hidden)return;
   claiming=attempted=gift.disabled=true;
   try{
    const {coins}=await api.social('claim',ref);
    note.textContent=coins===10000?'Вы получили 1 золотой! Вернитесь на карту.':coins?'Зачислено медных монет — '+coins+'. Вернитесь на карту.':'Подарок недоступен или уже получен.';
    referral=null;
    try{sessionStorage.removeItem('hm-referral');}catch{}
    history.replaceState(null,'',location.pathname);gift.hidden=true;
   }catch(e){
    gift.disabled=false;
    note.textContent=e.message==='hero-busy'?'Сначала завершите бой или выйдите из очереди. Приглашение сохранено.':'Не удалось проверить подарок.';
   }finally{claiming=false;}
  };
  if(!attempted&&!gift.hidden&&!gift.disabled)gift.onclick();
  const next=JSON.stringify([data.friends,data.blocked,state,el('hm-break')?.hidden]);
  if(signature===next)return;
  signature=next;list.replaceChildren();
  if(!data.friends.length)list.textContent='Список пока пуст. Обменяйтесь кодами с другом.';
  if(data.blocked?.length&&window.HMCall){
   const box=window.HMCall.add(list,'details',null,'call-box');
   window.HMCall.add(box,'summary','Чёрный список · '+data.blocked.length);
   for(const f of data.blocked)window.HMCall.btn(box,'Разблокировать · '+(f.name||'Герой'),()=>refresh('unblock',f.code));
  }
  const confirmed=data.friends.filter(f=>f.state==='friend');
  if(controls){
   el('friend-summary').textContent='Друзья в сети · '+confirmed.filter(f=>f.online).length+' из '+confirmed.length;
  }
  for(const f of data.friends){
   const row=document.createElement('section'),title=document.createElement('strong');
   const label=f.state==='guest'?'вызов с карты':f.state==='sent'?'заявка отправлена':f.state==='received'?'входящая заявка':f.online?'в сети':'не в сети';
   title.textContent=(f.name||'Герой')+' · '+label;
   row.append(title);
   if(f.state==='friend'){
    if(f.online&&f.phrase>=79&&f.phrase<=90&&window.HMCall){
     const badge=window.HMCall.jewel(f.phrase-69);badge.classList.add('call-emote');row.append(badge);
    }
    const card=document.createElement('details'),summary=document.createElement('summary'),info=document.createElement('p');
    summary.textContent='Карточка игрока';
    const zone=({queue:'В поиске',game:'На карте',lobby:'На Арене',battle:'В бою'})[f.zone];
    const race=({human:'Люди',elf:'Эльфы',dwarf:'Гномы',dwarf:'Гномы',lizard:'Ящеры'})[f.faction];
    title.textContent=(f.name||'Герой')+' · '+(f.online?(zone||'В сети'):'Не в сети');
    const message=window.HMBrotherhood?.describe(f);
    if(message){const line=document.createElement('p');line.textContent=message;row.append(line)}
    info.textContent=[race,f.online?(zone||'В сети'):'Не в сети','Код: '+f.code].filter(Boolean).join(' · ');
    card.append(summary,info);row.append(card);
   }
   function button(text,fn,disabled=false){
    const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;b.disabled=disabled;row.append(b);
   }
   const unavailable=state!=='idle'||!el('hm-break').hidden;
   if(f.state==='received')button('Принять заявку',()=>refresh('accept',f.code));
   if(!data.blocked?.some(b=>b.code===f.code))button('Заблокировать',()=>refresh('block',f.code));
   if(f.invitation){
    if(window.HMBanners){row.classList.add('sealed');row.prepend(window.HMBanners.face(f),window.HMBanners.art(32))}
    button('Принять вызов',()=>run(()=>api.accept(f.invitation)),unavailable);
    button('Отклонить вызов',()=>refresh('decline',f.code));
   }else if(f.state==='friend')button('Вызвать на бой',()=>refresh('challenge',f.code),unavailable);
   if(f.state!=='guest')button(f.state==='friend'?'Удалить из друзей':f.state==='sent'?'Отменить заявку':'Отклонить заявку',()=>{
    if(f.state!=='friend'||confirm('Удалить друга и отменить взаимные вызовы?'))refresh('remove',f.code);
   });
   list.append(row);
  }
 }
 async function refresh(action='list',target){
  if(loading||!friends.open||friends.hidden||document.hidden)return;
  const current=epoch;loading=true;
  try{
   const data=await api.social(action,target);
   if(current!==epoch||friends.hidden)return;
   draw(data);
   if(action!=='list'){
    note.textContent=({block:'Игрок заблокирован',unblock:'Блокировка снята'})[action]||captions[action]||'';
    if(action==='request')el('friend-code').value='';
    if(action==='challenge'||action==='remove')run(api.status,true);
   }
  }catch(e){
   if(current===epoch)note.textContent=failures[e.message]||errors[e.message]||'Не удалось обновить список друзей.';
   if(e.status===401)run(api.status,true);
  }finally{loading=false;}
 }
 friends.ontoggle=()=>{
  epoch++;signature='';note.textContent='';if(controls)el('friend-summary').textContent='';list.replaceChildren();el('my-code').textContent='';
  if(friends.open)refresh();
 };
 el('friend-add').onsubmit=e=>{e.preventDefault();refresh('request',el('friend-code').value.trim().toLowerCase());};
 el('friend-refresh').onclick=()=>refresh();
 setInterval(()=>refresh(),10000);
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
   row.textContent=[item.number&&'№ '+Number(item.number),new Date(item.endedAt).toLocaleString('ru-RU'),({win:'Победа',loss:'Поражение',draw:'Ничья'})[item.result],name+level,reason,item.rating?'Рейтинг: '+item.rating.elo+' ('+(item.rating.delta>0?'+':'')+item.rating.delta+')':item.rating===null?'Вне зачёта':null,item.series?'Встречи в архиве (В/П/Н): '+[item.series.win,item.series.loss,item.series.draw].join('/'):null,Number.isInteger(item.moves)?'Обменов: '+item.moves:null,item.friendly?'По приглашению':null,Number.isInteger(item.waitMs)?'Поиск: '+Math.round(item.waitMs/1000)+' с':null].filter(Boolean).join(' · ');
   window.HMFaces?.badge(row,opponent?.face);
   if(/^\d{12}$/.test(item.number)){
    const copy=document.createElement('button');
    copy.type='button';copy.textContent='Копировать номер';
    copy.onclick=async()=>{
     try{await navigator.clipboard.writeText(String(Number(item.number)));copy.textContent='Скопировано';}
     catch{copy.textContent='Номер для копирования: '+Number(item.number);copy.style.userSelect='text';}
    };
    row.append(' ',copy);window.HMCall?.gratitude(row,String(item.number),api);
    if(film)window.HMChronicle.button(row,'Повтор',()=>openReplay(String(item.number)));
   }
   out.append(row);
  }
 }catch{if(seq===historyRead)out.textContent='История временно недоступна.'}
};
window.addEventListener('hashchange',()=>location.reload());
async function queue(){lastQueue=Date.now();return api.queue({confirm:true});}
el('queue').onclick=()=>run(()=>{search=true;return queue()});
el('invite').onclick=()=>{search=false;run(api.invite);};
el('accept').onclick=()=>{search=false;run(async()=>{const result=await api.accept(code);try{sessionStorage.removeItem(inviteKey)}catch{}return result;});};
again.onclick=()=>run(()=>api.rematch(currentMatch));
el('leave').onclick=()=>{search=false;run(async()=>{const data=await api.leave();state='';history.replaceState(null,'',location.pathname);return data;});};
el('copy').onclick=async()=>{if(!el('link').value)return;try{await navigator.clipboard.writeText(el('link').value);el('status').textContent='Ссылка скопирована.';}catch{el('link').select();el('status').textContent='Скопируйте выделенную ссылку вручную.';}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy&&form.hidden&&login.hidden)run(api.status,true);});
const sync=()=>{if(!busy&&!document.hidden&&login.hidden)run(api.status,true)};
window.addEventListener('pageshow',e=>{if(e.persisted)sync()});
window.addEventListener('online',sync);
window.addEventListener('focus',sync);
run(api.status,true);
let idleChecks=0;
let retryDelay=2000;
async function recover(){
 if(document.hidden||busy||!login.hidden||!form.hidden||heroReady)return;
 await run(api.status,true);
 retryDelay=heroReady?2000:Math.min(30000,retryDelay*2);
}
function scheduleRecovery(){
 setTimeout(async()=>{try{await recover()}finally{scheduleRecovery()}},heroReady?15000:retryDelay);
}
if(window.HMBanners)scheduleRecovery();
setInterval(()=>{if(document.hidden||busy||!login.hidden||!heroReady&&!form.hidden)return;
 if(panel&&state==='idle'&&!search&&heroReady&&!blocked&&el('hm-break')?.hidden&&++idleChecks%3)return;
 run(async()=>{
 if(state==='queued'&&!offer&&search&&heroReady&&Date.now()-lastQueue>=18000){
  lastQueue=Date.now();
  const data=await api.queue({renew:true});
  if(data.state==='idle')search=false;
  return data;
 }
 const data=await api.status();
 if(!data.maintenance&&data.state==='queued'&&!data.offer&&!search){search=true;lastQueue=0;}
 return data;
 },true);},2000);
})();

// The shared fullscreen button is inserted by screen.js after the lobby script.
document.addEventListener('DOMContentLoaded',()=>{
 const header=document.querySelector('main > header');
 const full=document.querySelector('body > button[aria-label="Во весь экран"], body > button[aria-label="Выйти из полноэкранного режима"]');
 if(header&&full){
  full.classList.add('arena-full');
  header.insertBefore(full,header.querySelector('.close'));
 }
},{once:true});
