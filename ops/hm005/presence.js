(()=>{
 const zone=location.pathname.endsWith('battle.html')?'battle':location.pathname.endsWith('arena.html')?'lobby':'game';
// Cosmetic map layer. Coordinates come from the same discovered hexes as local movement.
function livingWorld(refresh){
 const controls=document.querySelector('.map-ctrl');
 const hands=['Обычное','Левая рука','Правая рука'];
 let hand=0;
 try{hand=Number(localStorage.getItem('hm350-hand'))||0}catch{}
 function layout(){
  if(!hands[hand])hand=0;
  document.body.dataset.mapHand=String(hand);
 }
 layout();
 const menu=document.getElementById('mm-sub-online');
 const nodes=new Map(),recent=new Map();
 const faces=['Привет!','Ха-ха!','Спасибо!','Сразимся?','Удачи!','Впечатляет!','До встречи!','Невероятно!','В бой!','Мира вам!','Победа!','Моё почтение!','О нет!','Смущение','Грусть','Тревога','Сожалею','Гнев','Задумчивость','Отдыхаю','Сомнение','Сосредоточен','Облегчение','Гордость'];
 let following=null,others=null,names=false,friendsOnly=false;
 try{names=localStorage.getItem('hm-map-names')==='1'}catch{}
 // The first 24 slots are the network reaction IDs. Only local controls use relics.
 const relics={24:2,25:4,27:5,28:0,41:3,42:1,
  44:3,45:13,46:10,47:3,48:10,49:14,
  58:3,59:6,60:0,61:7,62:9,63:14,
  64:6,65:6,66:1,67:5};
 const sprite=(kind,i)=>{
  if(kind==='faces'&&(i<24||i>=36&&i<=43&&!Object.hasOwn(relics,i))){
   const tile=i<24?i:i-12;
   return "url('/online/moods350.webp') "+(tile%6*20)+'% '+Math.floor(tile/6)*20+'% / 600% 600% no-repeat';
  }
  if(kind==='faces'&&Object.hasOwn(relics,i)){
   const tile=relics[i];
   return "url('/online/relics350.webp') "+(tile%4*100/3)+'% '+(Math.floor(tile/4)*100/3)+'% / 400% 400% no-repeat';
  }
  if(kind==='faces')return "url('/online/crossroads350.svg') "+(i%10*100/9)+'% '+(Math.floor(i/10)*100/7)+'% / 1000% 800% no-repeat';
  const cols=kind==='faces'?6:4;
  const sheet={faces:"url('/online/hall/meet-faces.webp')",frames:"url('/online/hall/meet-frames.webp')",tools:"url('/online/hall/meet-tools.webp')"};
  return sheet[kind]+' '+(i%cols*100/(cols-1))+'% '+(Math.floor(i/cols)*100/3)+'% / '+(cols*100)+'% 400% no-repeat';
 };
 function icon(parent,kind,i){
  const mark=document.createElement('span');mark.className='meet-icon';mark.style.background=sprite(kind,i);
  mark.setAttribute('aria-hidden','true');parent.prepend(mark);
 }
 function dots(){
  window.hmWorldDots=Array.from(nodes.values(),v=>({pos:v.player.pos,friend:v.player.link==='friend'}));
  if(typeof MapView!=='undefined')MapView.refreshPeople?.();
 }
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const e of entries)e.target.style.visibility=e.isIntersecting?'':'hidden';
 },{rootMargin:'120px'}):null;
 let syncMessage="",hidden=false,lastArea,expiry,moveTimer;
 try{hidden=localStorage.getItem('hm-world-hidden')==='1'}catch{}
 const add=(parent,tag,text)=>{
  const n=document.createElement(tag);n.textContent=text||'';parent.append(n);return n;
 };
 const button=(parent,text,click)=>{
  const b=add(parent,'button',text);b.type='button';b.onclick=e=>{e.stopPropagation();click(b)};return b;
 };
 const panel=add(document.body,'dialog');panel.id='world-profile';
 const list=button(menu,'Игроки на карте',()=>show());
 if(controls){
  const quick=button(controls,'',()=>show());
  quick.id='hm350-near';quick.setAttribute('aria-label','Герои и друзья');
  icon(quick,'faces',64);
 }
 const toggle=button(menu,'',()=>{
  hidden=!hidden;
  try{localStorage.setItem('hm-world-hidden',hidden?'1':'0')}catch{}
  clear();refresh();
 });
 toggle.id='world-switch';list.id='world-nearby';
 function area(){
  if(hidden||document.hidden||!document.body.classList.contains('mode-map')||
     typeof MapView==='undefined'||!MapView.state||typeof Profile==='undefined')return null;
  const s=MapView.state,loc=Profile.data.loc||'map';
  return [loc,s.seed,s.ver,loc==='tower'?s.floor||1:0].join(':');
 }
 function meetingText(q){
  if(q.invitation)return 'Зовёт на встречу';
  return q.response==='coming'?'Уже идёт':q.response==='later'?'В другой раз':'';
 }
 function labels(){
  const quick=document.getElementById('hm350-near');if(quick)quick.disabled=hidden;
  list.hidden=hidden;list.textContent='Игроки на карте · '+(syncMessage?'…':nodes.size);
  toggle.textContent=hidden?'Показывать игроков и меня':'Скрыть игроков и меня';
 }
 function updateWorldCount(){
  const line=panel.querySelector('#world-count');
  if(line)line.textContent=others===null?'Обновляем карту…':'Других героев в локации: '+others+' · На открытых клетках: '+nodes.size+(others>nodes.size?' · Остальные за границей разведки.':'');
 }
 function stopFollowing(){
  following=null;
  if(typeof MapView!=='undefined')MapView.stopFollowing?.();
 }
 function follow(){
  if(!following)return;
  const q=nodes.get(following)?.player;
  if(!q||!q.invited_route||q.link!=='friend'||area()!==lastArea||window.hmMapSearch||window.hmOfferPending){stopFollowing();return}
  if(!panel.open&&!document.querySelector('dialog[open],.modal-back:not([hidden])')&&window.hmCanLeave?.()&&!window.hmMapWalking?.()){
   if(!MapView.walkToFriend(q.pos))stopFollowing();
  }
 }
 window.addEventListener('hm-manual-route',stopFollowing);
 function clear(){
  stopFollowing();
  clearTimeout(expiry);
  for(const {node} of nodes.values())node.remove();
  others=null;updateWorldCount();observer?.disconnect();nodes.clear();dots();labels();
 }
 window.addEventListener('resize',()=>{if(panel.open)panel.style.margin='auto'});
   function league(elo){
 const names=['Странник','Ратник','Воин','Ветеран','Мастер','Магистр','Чемпион','Властитель','Легенда','Бессмертный'];
 return names[Math.min(9,Math.max(0,Math.floor(elo/200)-3))];
}
 function show(p,anchor,cell){
  panel.replaceChildren();
  panel.scrollTop=0;
  const bar=add(panel,'div');bar.className='meet-bar';
  const title=add(bar,'h3',p?'Карточка героя':cell==null?'Игроки на карте':'Игроки на этой клетке');
  title.id='meet-title';panel.setAttribute('aria-labelledby',title.id);
  const close=button(bar,'',()=>panel.close());
  close.className='world-close';close.setAttribute('aria-label','Закрыть');
  if(!p){

   if(cell==null){
    add(panel,'p').id='world-count';updateWorldCount();
    if(following)button(panel,'Перестать следовать',()=>{stopFollowing();show()});
   }
   if(friendsOnly&&cell==null&&!Array.from(nodes.values()).some(v=>v.player.link==='friend'))add(panel,'p','Друзей рядом нет. В разделе «Отображение и видимость» можно показать всех.');
   if(recent.size){
    const history=add(panel,'details');
    add(history,'summary','Недавние встречи · эта сессия');
    history.ontoggle=()=>{
     if(history.childElementCount>1)return;
     for(const [token,name] of [...recent].reverse()){
     const q=nodes.get(token)?.player;
      if(q)button(history,name,()=>show(q));else add(history,'p',name);
     }
    }
   }
   const prefs=add(panel,'details');
   add(prefs,'summary','Отображение и видимость');
   button(prefs,'Управление · '+hands[hand],b=>{
    hand=(hand+1)%3;layout();
    b.textContent='Управление · '+hands[hand];
    try{localStorage.setItem('hm350-hand',String(hand))}catch{}
   });
   add(prefs,'p','Видны герои на открытых вами клетках той же локации и этажа. Бирюзовая метка — игрок, золотая — друг. В бою герой скрыт.');
   icon(button(prefs,names?'Скрыть имена и уровни':'Показать имена и уровни',()=>{
    names=!names;try{localStorage.setItem('hm-map-names',names?'1':'0')}catch{}
    for(const v of nodes.values())v.label.style.display=names?'':'none';
    show(null,null,cell);
   }),'frames',names?6:5);
   icon(button(prefs,friendsOnly?'Показать всех':'Только друзья в списке',()=>{friendsOnly=!friendsOnly;show(null,null,cell)}),'tools',9);
   icon(button(prefs,'Обновить карту',()=>{refresh();panel.close()}),'tools',3);
   icon(button(prefs,'Показать мой статус',()=>{show();const box=Array.from(panel.querySelectorAll('details')).find(d=>d.textContent.includes('Мой статус и сигналы'));if(box){box.open=true;box.scrollIntoView({block:'nearest'})}}),'tools',8);
   window.HMCall?.settings(panel);
   if(!nodes.size)add(panel,'p',syncMessage||'На открытой части карты пока никого нет. Для встречи откройте одну локацию и проверьте, что оба героя видимы.');
   for(const {player:q} of nodes.values()){
    if(cell!=null?q.pos!==cell:friendsOnly&&q.link!=='friend')continue;
    const friend=q.link==='friend',signal=friend&&window.HMBrotherhood?.describe(q);
    const entry=button(panel,(friend?'★ ':'')+q.profile.name+' · ур. '+q.profile.level+(signal?' · '+signal:''),()=>show(q));
    entry.className='meet-entry';
    const avatar=document.createElement('img');avatar.alt='';avatar.width=36;avatar.height=36;
    avatar.style.cssText='vertical-align:middle;border-radius:50%;margin-right:6px';
    paint(avatar,q.profile);entry.prepend(avatar);
    if(meetingText(q))icon(add(entry,'strong',' · '+meetingText(q)),'faces',q.invitation?47:q.response==='coming'?48:49);
    if(q.saying)add(entry,'strong',' · '+HMWords.lines[q.saying-1]);
    if(q.reaction)entry.append(document.createTextNode(' · '+faces[q.reaction-1]));
    const state=q.searching?1:q.mood===5?4:q.mood===4?3:q.mood===2?2:friend?0:7;
    const status=add(entry,'small',['На связи','В поиске','Исследует мир','Занят','Не беспокоить','','','На карте'][state]);
    status.style.display='block';icon(status,'faces',36+state);
   }
   window.HMBrotherhood?.controls(panel,window.HMNetworkLobby.create());
  }else{
   const f=p.profile;
   recent.delete(p.token);recent.set(p.token,f.name);
   if(recent.size>20)recent.delete(recent.keys().next().value);
   const hero=add(panel,'div');hero.className='meet-hero';
   const frame=add(hero,'div');frame.className='meet-frame';frame.style.background=sprite('faces',68+Math.min(5,Math.floor(p.wins/10)));
   const pic=add(frame,'img');paint(pic,f);pic.alt='';
   const bio=add(hero,'div');
   add(bio,'h3',f.name);
   add(bio,'small',({human:'Люди',dwarf:'Гномы',elf:'Эльфы',lizard:'Ящеры'})[f.faction]+' · Ур. '+f.level);
   add(bio,'div',p.searching?'Ищет соперника':p.link==='friend'?'Друг на карте':'На карте').className='meet-state';
   if(p.saying)add(bio,'p',HMWords.lines[p.saying-1]);
   if(p.reaction)icon(add(bio,'div',faces[p.reaction-1]),'faces',p.reaction-1);
   const stats=add(panel,'div');stats.className='meet-stats';
   for(const [label,value] of [['Лига',league(p.elo)],['Рейтинг',p.elo],['Победы',p.wins+' / '+p.played]]){
    const slot=add(stats,'div');add(slot,'small',label);add(slot,'b',String(value));
   }
   const note=add(panel,'div');note.className='meet-note';note.setAttribute('role','status');
   const actions=add(panel,'div');actions.className='meet-actions';
   const detail=add(panel,'div');detail.className='meet-report';
   let acceptedRoute=false;
   let busy=false;
   async function act(action,b){
    if(busy)return;
    if(!nodes.has(p.token)||area()!==lastArea){note.textContent='Игрок ушёл.';return}
    if(!window.hmCanLeave?.()||window.hmMapSearch){note.textContent='Дождитесь сохранения или завершите поиск.';return}
    busy=true;b.disabled=true;
    try{
     const reply=action==='world-coming'||action==='world-later';
     const result=await window.HMNetworkLobby.create().social(action,reply?p.invitation:p.token);
     if(action==='world-meet'){
      note.textContent='Приглашение отправлено. Оставайтесь на этой клетке до минуты.';
      refresh();return;
     }
     if(reply){
      acceptedRoute=action==='world-coming';
      panel.querySelector('.meeting-reply')?.remove();
      note.textContent=action==='world-coming'?'Ответ отправлен. Чтобы идти, нажмите «Следовать за другом».':'Ответ отправлен.';
      refresh();return;
     }
     if(action==='world-block'){note.textContent='Вызовы и эмоции скрыты. Снять блокировку можно на Арене.';refresh();return}
     if(action==='world-inspect'){
      const items=result.gear.map(id=>Gear.ITEMS.find(i=>i.id===id)?.name).filter(Boolean);
      detail.replaceChildren();
      const {self,other}=result.comparison||{};
      if(self&&other){
       add(detail,'h4','Сравнение на Арене');
       const table=add(detail,'table');table.className='meet-compare';
       const head=add(table,'thead'),titles=add(head,'tr');
       for(const label of ['Параметр','Вы',f.name])add(titles,'th',label).scope='col';
       const body=add(table,'tbody');
       for(const key of ['level','max','power','defense','initiative','block','ricochet','fury','cunning','venom']){
        const row=add(body,'tr'),label=({level:'Уровень',max:'Макс. ХП'})[key]||Gear.STAT_NAMES[key];
        add(row,'th',label).scope='row';
        const unit=['level','max','power','defense'].includes(key)?'':'%';
        for(const value of [self[key],other[key]]){
         const cell=add(row,'td',value+unit);
         if(self[key]!==other[key]&&value===Math.max(self[key],other[key]))cell.className='meet-higher';
        }
       }
       add(detail,'small','Бонусы до применения ограничений боя.').className='meet-hint';
      }else add(detail,'small','Сравнение недоступно. Проверьте готовность обоих героев к Арене.');
      add(detail,'strong','Медали · '+result.medals+(result.explorer?' · Исследователь':''));
      add(detail,'h4','Снаряжение');
      if(!items.length)add(detail,'small','Нет надетых предметов');
      for(const name of items)add(detail,'div',name);
      add(detail,'h4','Последние встречи');
      if(!result.history.length)add(detail,'small','Общих боёв пока нет');
      for(const h of result.history){
       const line=add(detail,'div','№ '+h.number);
       add(line,'b',({win:'Победа',loss:'Поражение',draw:'Ничья'})[h.outcome]);
      }
      detail.hidden=false;b.setAttribute('aria-expanded','true');
      detail.scrollIntoView({block:'nearest'});
      b.disabled=false;return;
     }
     if(action==='world-duel'){
      panel.close();window.hmEnterArena('friends');
     }else{
      b.textContent=action==='world-request'?'Заявка отправлена':'Теперь вы друзья';
      note.textContent='Список друзей доступен на Арене.';
     }
    }catch(e){
     note.textContent=({'meeting-wait':'Между приглашениями нужна минута.','meeting-unavailable':'Встреча недоступна. Проверьте, что оба открыли клетки друг друга и находятся на карте.',quiet:'Игрок включил «Не беспокоить».','player-gone':'Игрок ушёл с карты.',cooldown:'Между вызовами нужно подождать 30 секунд.',maintenance:'Арена обновляется.','already-waiting':'Очередь или приглашения заняты.'})[e.message]||'Не удалось отправить. Проверьте связь.';
     b.disabled=false;
    }finally{busy=false}
   }
   if(p.link==='sent')icon(add(bio,'div','Заявка отправлена'),'tools',7);
   else if(p.link!=='friend')button(actions,p.link==='received'?'Принять дружбу':'Добавить в друзья',b=>act(p.link==='received'?'world-accept':'world-request',b));
   if(p.link==='friend'){
    if(p.invitation){
     const box=add(panel,'div');box.className='meeting-reply';actions.before(box);
     icon(add(box,'strong','Друг приглашает к себе. Ответ не перемещает героя.'),'faces',44);
     button(box,'Уже иду',b=>act('world-coming',b));
     button(box,'В другой раз',b=>act('world-later',b));
    }else{
     if(p.response)add(bio,'strong','Ответ друга · '+meetingText(p));
     icon(button(actions,'Позвать к себе',b=>act('world-meet',b)),'faces',45);
    }
    icon(button(actions,following===p.token?'Перестать следовать':'Следовать за другом',()=>{
     if(following===p.token){stopFollowing();panel.close();return}
     const q=nodes.get(p.token)?.player;
     if(q?.link!=='friend'||area()!==lastArea){note.textContent='Друг уже ушёл.';return}
     if(!q.invited_route&&!(acceptedRoute&&q.pos===p.pos&&q.invitation===p.invitation)){note.textContent='Для маршрута примите приглашение друга на встречу.';return}
     if(!window.hmCanLeave?.()||!MapView.walkToFriend(q.pos)){note.textContent='Дождитесь остановки и сохранения героя.';return}
     following=p.token;panel.close();
     MapView.toast('Идём за другом. Коснитесь карты, чтобы остановиться.',3500);
    }),'faces',46);
    const signal=window.HMBrotherhood?.describe(p);
    if(signal)add(panel,'p',signal);
    if(p.phrase>=79&&p.phrase<=90&&window.HMCall){
     const emotion=window.HMCall.jewel(p.phrase-69);emotion.classList.add('call-emote');panel.append(emotion);
    }
    window.HMBrotherhood?.controls(panel,window.HMNetworkLobby.create());
   }
   button(actions,'Вызвать на Арену · без рейтинга',b=>act('world-duel',b)).classList.add('world-duel');
   button(actions,'Показать на карте',()=>{
    const current=nodes.get(p.token)?.player;
    if(!current||area()!==lastArea||!MapView.focusPlayer(current.pos)){note.textContent='Игрок ушёл с карты.';return}
    panel.close();
   });
   const inspect=button(actions,'Сравнить героев · вещи и бои',b=>{
    if(detail.childElementCount){detail.hidden=!detail.hidden;b.setAttribute('aria-expanded',String(!detail.hidden));return}
    act('world-inspect',b);
   });
   inspect.className='meet-inspect';inspect.setAttribute('aria-expanded','false');icon(inspect,'faces',66);
   icon(button(panel,'Все игроки на карте',()=>show()),'tools',9);
   const privacy=add(panel,'details');add(privacy,'summary','Приватность');
   icon(button(privacy,'Игнорировать',b=>{if(confirm('Скрыть вызовы и эмоции этого героя?'))act('world-block',b)}),'tools',11);
  }
  if(p){
   const ring=add(panel,'details');
   const shortcuts=add(panel,'details');
   shortcuts.className='hm350-shortcuts';
   panel.querySelector('.meet-hero').after(shortcuts);
   const heading=add(shortcuts,'summary','Быстрые действия');
   const dial=add(shortcuts,'div');dial.className='hm350-dial';
   const jump=target=>{
    if(!target)return;
    shortcuts.open=false;
    if(target.tagName==='DETAILS')target.open=true;
    const focus=target.querySelector('summary')||target;
    focus.focus({preventScroll:true});
    focus.scrollIntoView({block:'nearest'});
   };
   const shortcut=(label,index,get)=>{
    const key=button(dial,label,()=>jump(get()));
    icon(key,'faces',index);
   };
   shortcut('Поединок',28,()=>panel.querySelector('.world-duel'));
   shortcut('Сравнить',42,()=>panel.querySelector('.meet-inspect'));
   shortcut('Фразы',24,()=>panel.querySelector('.hm350-say'));
   shortcut('Ответ',41,()=>ring);
   shortcut('Эмоции',25,()=>panel.querySelector('.hm350-react'));
   shortcut('Карта',27,()=>Array.from(panel.querySelectorAll('.meet-actions button')).find(b=>b.textContent.startsWith('Показать на карте')));
   const center=button(dial,'Назад',()=>{shortcuts.open=false;heading.focus()});
   center.className='hm350-center';
   shortcuts.ontoggle=()=>{if(shortcuts.open)shortcuts.scrollIntoView({block:'nearest'})};

   add(ring,'summary','Быстрый ответ · виден всем рядом');
   const wheel=add(ring,'div');wheel.className='hm350-wheel';
   const info=add(ring,'p','Выберите фразу');info.setAttribute('role','status');
   for(const [i,id] of [2,91,41,52,61,94].entries()){
    const b=button(wheel,HMWords.lines[id-1],async()=>{
     if(wheel.inert)return;
     wheel.inert=true;
     try{await HMNetworkLobby.create().social('say',id);info.textContent='Вы · '+HMWords.lines[id-1]}
     catch{info.textContent='Проверьте связь и подождите 12 секунд.'}
     finally{wheel.inert=false}
    });
    icon(b,'faces',58+i);
   }
  }
  HMWords.mount(panel,add,button);
  const reactions=add(panel,'details');reactions.className='hm350-react';
  const summary=add(reactions,'summary','Эмоция для всех на карте');icon(summary,'tools',10);
  const feedback=add(reactions,'p','Видна 12 секунд на открытой клетке.');feedback.setAttribute('role','status');
  const grid=add(reactions,'div');grid.className='meet-grid';
  faces.forEach((label,i)=>{
   const b=button(grid,'',async()=>{
    if(grid.inert)return;
    grid.inert=true;
    try{await window.HMNetworkLobby.create().social('reaction',i+1);feedback.textContent='Вы: '+label}
    catch{feedback.textContent='Подождите 12 секунд и проверьте связь с картой.'}
    finally{grid.inert=false}
   });
   b.title=label;b.setAttribute('aria-label',label);b.style.background=sprite('faces',i);
  });
  panel.style.setProperty('--scene',p?'100% 100%':'0% 100%');
  for(const [text,key] of [['Вызвать на Арену',0],['Добавить в друзья',1],['Показать на карте',5],['Принять дружбу',2]]){
   const item=Array.from(panel.querySelectorAll('.meet-actions button')).find(b=>b.tagName==='BUTTON'&&b.textContent.startsWith(text));
   if(item)icon(item,'faces',({0:28,1:64,2:65,5:67})[key]);
  }
  if(!panel.open)panel.showModal();
  panel.scrollTop=0;
  panel.style.margin='auto';
  if(anchor&&innerWidth>panel.offsetWidth+anchor.width+32){
   const x=anchor.right+10+panel.offsetWidth<innerWidth?anchor.right+10:anchor.left-panel.offsetWidth-10;
   if(x>=8)panel.style.margin=Math.max(8,Math.min(innerHeight-panel.offsetHeight-8,anchor.top-panel.offsetHeight/2))+'px 0 0 '+x+'px';
  }
 }
 function winter(f){return f.winter===true&&f.faction==='human'&&['m','f'].includes(f.gender)}
 function paint(img,f){
  if(window.HMFaces?.valid(f.face)){HMFaces.decorate(img,f.face);return}
  img.src=portrait(f);
  if(winter(f)){
   img.style.objectFit='cover';
   img.style.objectPosition=f.gender==='m'?'right center':'left center';
  }
 }
 function portrait(f){return winter(f)?'/online/knights349.webp': '/art/map/hero-'+Factions.heroKind(f.faction,f.gender)+'.webp'}
 function unavailable(message){
  syncMessage=message;clear();
 }
 function render(data){
  if(data?.area && window.hmLook!==(data.equipped||null)){
   window.hmLook=window.HMFaces?.valid(data.equipped)?data.equipped:null;
   MapView.refreshPlayerArt();MapView.renderHud();
  }
  const key=area(),anchor=document.getElementById('l-player');
  if(!key||key!==data.area||!anchor||!Array.isArray(data.people)){
   unavailable(data.active?'Сначала завершите бой на Арене.':'Ждём сохранения позиции на карте…');return;
  }
  syncMessage='';
  if(key!==lastArea)clear();
  lastArea=key;
  others=Number.isSafeInteger(data.others)?data.others:data.people.length;
  clearTimeout(expiry);expiry=setTimeout(clear,20000);
  const keep=new Set(),counts=new Map(),totals=new Map();
  for(const p of data.people)totals.set(p.pos,(totals.get(p.pos)||0)+1);
  const messages=[];
  for(const p of data.people){
   const point=MapView.worldPoint(p.pos);if(!point)continue;
   const n=counts.get(p.pos)||0;counts.set(p.pos,n+1);
   let item=nodes.get(p.token);
   if(!item){
    const svg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
    const node=svg('g'),base=svg('ellipse'),figure=svg('svg'),art=svg('image');
    figure.setAttribute('overflow','hidden');figure.append(art);art.setAttribute('height',44);art.setAttribute('preserveAspectRatio','none');
    for(const [key,value] of Object.entries({cx:22,cy:39,rx:18,ry:6,fill:'#143537',stroke:'#42d5c3','stroke-width':2}))base.setAttribute(key,value);
    figure.setAttribute('width',44);figure.setAttribute('height',44);
    const mark=svg('text');mark.textContent='⚔';mark.setAttribute('x',28);mark.setAttribute('y',9);
    mark.setAttribute('style','font:bold 19px serif;fill:#ffe198;stroke:#341908;stroke-width:3;paint-order:stroke');
    const emblem=svg('svg');
    for(const [k,v] of Object.entries({x:-4,y:-5,width:21,height:21,viewBox:'0 0 144 144',overflow:'hidden'}))emblem.setAttribute(k,v);
    const shield=svg('image');shield.setAttribute('href','/online/hall/heraldry.webp');shield.setAttribute('width',1152);shield.setAttribute('height',1008);
    emblem.append(shield);node.append(base,figure,mark,emblem);
    node.setAttribute('class','world-traveller');
    node.setAttribute('pointer-events','none');
    const label=svg('text');label.setAttribute('x',22);label.setAttribute('y',57);label.setAttribute('text-anchor','middle');
    label.setAttribute('style','font:bold 12px system-ui;fill:#fff4c6;stroke:#1e1108;stroke-width:3;paint-order:stroke');
    const bubble=svg('svg');bubble.setAttribute('x',5);bubble.setAttribute('y',-42);bubble.setAttribute('width',34);bubble.setAttribute('height',34);bubble.setAttribute('overflow','hidden');
    const face=svg('image');face.setAttribute('href','/online/moods350.webp');face.setAttribute('width',600);face.setAttribute('height',600);bubble.append(face);
    const speech=svg('g'),plate=svg('path'),words=svg('text');
    speech.setAttribute('transform','translate(22 -22)');
    plate.setAttribute('fill','#221308');plate.setAttribute('stroke','#edbf6c');
    words.setAttribute('style','font:bold 12px system-ui;fill:#fff1cb;text-anchor:middle');
    speech.append(plate,words);
    node.append(label,bubble,speech);observer?.observe(node);
    item={node,figure,base,mark,emblem,label,bubble,speech};nodes.set(p.token,item);
   }
   const {node}=item;item.emblem.style.display=p.link==='friend'?'':'none';item.mark.style.display=p.searching?'':'none';
   item.label.textContent=String(p.profile.name).slice(0,12)+' · '+p.profile.level+' · '+league(p.elo||1000);item.label.style.display=names?'':'none';
   if(item.player?.saying!==p.saying){
    const group=item.speech;
    group.style.display=p.saying?'':'none';
    const line=HMWords.lines[p.saying-1]||'';
    group.lastChild.textContent=line;
    const w=6+line.length*4.6;
    group.firstChild.setAttribute('d',`M-${w} -16 H${w} V6 H5 L0 12 -5 6 H-${w} Z`);
   }
   item.bubble.style.display=p.reaction?'':'none';
   if(p.reaction)item.bubble.setAttribute('viewBox',[(p.reaction-1)%6*100,Math.floor((p.reaction-1)/6)*100,100,100].join(' '));
   item.group=n===2&&totals.get(p.pos)>3;
   if(item.group){
    item.mark.textContent='+'+(totals.get(p.pos)-3);
    item.mark.style.display='';
   }else if(item.mark.textContent!=='⚔')item.mark.textContent='⚔';
   if(!node.isConnected)anchor.before(node);
   if(item.player?.reaction!==1&&p.reaction===1&&!document.body.classList.contains('meet-eco')&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
    item.base.animate?.([{opacity:1},{opacity:.15},{opacity:1}],{duration:480,iterations:2});
   const faceKey=p.profile.face;
   const custom=window.HMFaces?.valid(faceKey);
   const src=custom?HMFaces.sheet:portrait(p.profile);
   const art=item.figure.firstChild;
   const offset=custom?String(-44*(HMFaces.slot(faceKey)%2)):winter(p.profile)&&p.profile.gender==='m'?'-44':'0';
   const top=custom&&HMFaces.slot(faceKey)>1?'-44':'0';
   if(art.getAttribute('href')!==src||art.getAttribute('x')!==offset||art.getAttribute('y')!==top){
    art.setAttribute('y',top);art.setAttribute('height',custom?88:44);
    art.setAttribute('width',custom||winter(p.profile)?88:44);
    art.setAttribute('x',offset);
    art.setAttribute('href',src);
   }
   item.base.setAttribute('stroke',p.link==='friend'?'#f6ba39':'#42d5c3');
   const dx=p.pos===MapView.state.pos?[45,-45,0][n]||0:(n===1?-24:n===2?24:0);
   const target='translate('+(point.x-22+dx)+'px,'+(point.y-(p.pos===MapView.state.pos&&n===2?80:MapView.map.cells[p.pos].building?17:33))+'px)';
   if(item.target!==target){
    if(item.point&&item.point.x!==point.x){
     item.figure.setAttribute('transform',point.x<item.point.x?'translate(44 0) scale(-1 1)':'translate(0 0)');
    }
    item.point=point;
    node.style.transform=item.target=target;
   }
   node.style.display=n>=3?'none':'';
   node.classList.toggle('world-friend',p.link==='friend');
   if(p.saying&&p.saying!==item.player?.saying)messages.push(p.profile.name+' · '+HMWords.lines[p.saying-1]);
   if(meetingText(p)&&(p.invitation!==item.player?.invitation||p.response!==item.player?.response)){
    messages.push(p.profile.name+' · '+meetingText(p));
   }
   keep.add(p.token);item.player=p;
  }
  for(const [id,item] of nodes)if(!keep.has(id)){observer?.unobserve(item.node);item.node.remove();nodes.delete(id)}
  if(messages.length)MapView.toast(messages.length===1?messages[0]+' · Игроки на карте':'Встречи на карте · '+messages.length,5500);
  labels();dots();
  updateWorldCount();follow();
 }
 // The touch that opens a profile on pointerup can also click a newly mounted
 // button. Only a fresh pointerdown or keyboard activation may use the dialog.
 let openingTap=false;
 panel.addEventListener('pointerdown',()=>{openingTap=false},true);
 panel.addEventListener('click',e=>{
  if(openingTap && e.detail>0){e.preventDefault();e.stopImmediatePropagation()}
 },true);
 panel.addEventListener('close',()=>{openingTap=false});
 window.hmWorldTap=(x,y)=>{
  if(following)stopFollowing();
  if(!nodes.size||area()!==lastArea||window.hmMapSearch)return false;
  const hit=document.elementFromPoint(x,y);
  if(hit?.closest('#l-mon,#l-player,#l-ev'))return false;
  for(const {node,player,group} of nodes.values()){
   const r=node.querySelector('image').getBoundingClientRect();
   if(!r.width||x<r.left||x>r.right||y<r.top||y>r.bottom)continue;
   if(!hit?.closest('#l-village,.bldg')||Math.abs(x-r.left-r.width/2)<r.width*.24){
    openingTap=true;if(group)show(null,r,player.pos);else show(player,r);return true;
   }
  }
  return false;
 };
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()});
 window.addEventListener('hm-map-change',()=>{if(area()!==lastArea)clear();clearTimeout(moveTimer);moveTimer=setTimeout(refresh,900)});
 window.addEventListener('wip-game-ready',refresh);
 labels();return {area,render,unavailable};
}

 const world=zone==='game'&&document.getElementById('mm-sub-online')?livingWorld(()=>{lastRead=0;pulse()}):null;
 let snapshot;
 let seenFriends,disconnects=0,errors=0,lastReport=0,lost=false,reconnects=0;
 function disconnected(){if(!lost)disconnects++;lost=true}
 window.addEventListener('offline',disconnected);
 window.addEventListener('error',()=>errors++);
 let inFlight=false,lastTouch=0,lastRead=0;
 async function pulse(){
  if(window.hmExiting||document.hidden||inFlight||Date.now()-lastRead<1000)return;
  lastRead=Date.now();
  const peek=zone==='game'&&lastRead-lastTouch<18000;
  inFlight=true;
  const started=performance.now();
  try{const response=await fetch('/qa/hm/hero',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({zone,peek,venue:document.querySelector('[data-hm-venue]')?.dataset.hmVenue,known:snapshot?.known||[],visible:!!world?.area()}),signal:AbortSignal.timeout(9000)});
   if(response.status>=500)disconnected();
   if(response.ok&&lost){lost=false;reconnects++;lastReport=0}
   if(!response.ok)world?.unavailable(response.status===401?'Войдите в игру повторно.':'Связь с картой прервана. Повторяем запрос…');
   if(response.ok&&!peek)lastTouch=Date.now();
   const data=response.ok?await response.json():{};
   if(response.ok){
    if(Array.isArray(data.friends)){
     const arrivals=data.friends.filter(f=>seenFriends&&!seenFriends.has(f.code));
     seenFriends=new Set(data.friends.map(f=>f.code));
     if(arrivals.length&&window.HMCall?.read('notify')!=='off'&&typeof MapView!=='undefined')
      MapView.toast('В сети друзей: +'+arrivals.length,4000);
    }
    if(Date.now()-lastReport>60000&&window.HMNetworkLobby&&document.readyState==='complete'){
     lastReport=Date.now();
     const edge=Math.min(screen.width,screen.height);
     const type=navigator.maxTouchPoints?(edge<600?'phone':'tablet'):'desktop';
     const load=performance.getEntriesByType('navigation')[0]?.loadEventEnd||0;
     window.HMNetworkLobby.create().social('device',[type,Math.round(load),Math.round(performance.now()-started),disconnects,errors,reconnects,window.hmSaveErrors||0]).catch(()=>{});
    }
    let notice=document.getElementById('hm-maintenance-plan');
    if(data.planned){
     if(!notice){
      notice=document.createElement('aside');notice.id='hm-maintenance-plan';notice.setAttribute('role','status');
      notice.style.cssText='position:fixed;top:env(safe-area-inset-top,0px);left:0;right:0;text-align:center;background:#30251a;color:#efdfb9;z-index:99999;pointer-events:none';
      document.body.append(notice);
     }
     notice.textContent='Обновление Арены · '+new Date(data.planned).toLocaleTimeString('ru-RU')+' · Завершите бой';
     clearTimeout(window.hmNoticeTimeout);window.hmNoticeTimeout=setTimeout(()=>notice.remove(),6000);
    }else notice?.remove();
   }
   if(zone==='game'&&response.ok){
    if(data.order){
     const changes=new Map(data.people.map(p=>[p.token,p]));
     data.people=data.order.map(token=>changes.get(token)||snapshot?.people.get(token));
     if(data.people.some(p=>!p)){snapshot=null;throw Error('incomplete-map')}
    }
    snapshot=data.known?{known:data.known,people:new Map(data.people.map(p=>[p.token,p]))}:null;
    world?.render(data);
    const menu=document.getElementById('m-more');
    if(!menu)return;
    const entry=document.getElementById('mm-online');
    let resume=document.getElementById('arena-active');
    if(!data.active)resume?.remove();
    else if(!resume&&entry){
     resume=document.createElement('button');resume.id='arena-active';resume.type='button';
     resume.textContent='Вернуться в бой';
     resume.onclick=()=>{if(window.hmCanLeave?.())location.assign('/online/battle.html#hm-arena');else alert('Дождитесь сохранения героя.');};
     entry.before(resume);
     if(typeof MapView!=='undefined')MapView.toast('Бой продолжается. Откройте меню, чтобы вернуться.',6000);
    }
    menu.classList.toggle('incoming-duel',!!data.pending);
    let notice=document.getElementById('arena-notice');
    if(!data.pending){notice?.remove();return;}
    if(!notice){
     notice=document.createElement('button');notice.id='arena-notice';notice.type='button';
     notice.onclick=()=>window.hmEnterArena('friends');
     const entry=document.getElementById('mm-online');
     if(!entry)return;
     entry.before(notice);
     if(typeof MapView!=='undefined')MapView.toast('Вас вызывают на Арену. Откройте меню.',5500);
    }
    notice.textContent='Вызовы на Арене · '+data.pending;
   }
  }catch{disconnected();world?.unavailable('Связь с картой прервана. Повторяем запрос…')}finally{inFlight=false}
 }
 let heartbeat;
 function stop(){clearInterval(heartbeat);heartbeat=undefined}
 function resume(){
  if(document.hidden)return stop();
  if(heartbeat===undefined)lastRead=0;
  const eco=window.HMCall?.read('energy')==='eco';
  document.body.classList.toggle('meet-eco',eco);
  if(heartbeat===undefined)heartbeat=setInterval(pulse,zone==='game'?(eco?8000:4000):20000);
  pulse();
 }
 resume();
 window.addEventListener('hm-energy',()=>{stop();resume()});
 window.addEventListener('pagehide',stop);
 for(const name of ['pageshow','online','focus'])window.addEventListener(name,resume);
 document.addEventListener('visibilitychange',resume);
})();

// Search continues only for an existing server ticket. Returning to a stale URL
// must never enqueue a player or accept a challenge.
(()=>{
 if(location.hash!=='#arena-search'||!/^\/online\/(index\.html)?$/.test(location.pathname))return;
 const bar=document.createElement('section'),status=document.createElement('span');
 bar.id='arena-map-search';bar.setAttribute('aria-label','Поиск на Арене');
 status.setAttribute('role','status');status.textContent='Проверка очереди…';bar.append(status);
 const button=(text,action)=>{
  const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=action;bar.append(b);return b;
 };
 const lobby=()=>{
  if(window.hmMapWalking?.()||!window.hmCanLeave?.()){
   status.textContent='Дождитесь завершения шага и сохранения';return;
  }
  location.replace('/online/arena.html');
 };
 const back=button('На Арену',lobby);
 let busy=false,active=true,api,renewed=0;
 let cancelRequested=false;
 button('Отменить поиск',()=>{cancelRequested=true;poll(true);});
 document.body.append(bar);
 window.hmMapSearch=true;
 function guard(e){
  if(!active||bar.contains(e.target)||e.target.closest?.('dialog,#splash,.modal-back [data-act=close]'))return;
  if(e.type==='keydown'&&e.key==='Tab')return;
  if(e.target.closest?.('#map-svg')&&e.type!=='click'&&e.type!=='keydown')return;
  e.preventDefault();e.stopImmediatePropagation();
 }
 const events=['pointerdown','click','keydown'];
 for(const name of events)window.addEventListener(name,guard,true);
 function done(text){
  active=false;window.hmMapSearch=false;window.hmOfferPending=false;
  for(const name of events)window.removeEventListener(name,guard,true);
  clearInterval(timer);bar.remove();history.replaceState(null,'',location.pathname);
  if(typeof MapView!=='undefined')MapView.toast(text);
 }
 async function poll(leaving=false){
  if(!active||busy||document.hidden||!window.HMNetworkLobby)return;
  busy=true;
  try{
   api ||= window.HMNetworkLobby.create();
   let d=await api.status();
   if(d.state==='matched'||d.state==='finished')return lobby();
   if(d.state!=='queued')return done('Поиск завершён. Вернитесь на Арену.');
   if(leaving||cancelRequested){await api.leave();return done('Поиск отменён.');}
   if(d.maintenance){status.textContent='Арена на обслуживании';return;}
   if(!d.offer&&Date.now()-renewed>=18000){
    renewed=Date.now();d=await api.queue({renew:true});
    if(d.state!=='queued')return done('Поиск завершён.');
   }
   if(cancelRequested)return;
   window.hmOfferPending=!!d.offer;
   if(d.offer){
    status.textContent=d.accepted?'Ожидание соперника':'Соперник найден!';
    back.textContent='Подтвердить на Арене';
    if(window.hmCanLeave?.())lobby();
    return;
   }
   back.textContent='На Арену';
   const seconds=Math.max(0,Math.floor(((api.now?.()??Date.now())-d.since)/1000))||0;
   status.textContent='Поиск · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · Обзор карты';
  }catch(e){status.textContent=e.status===401?'Войдите на Арену':'Восстанавливаем связь…';}
  finally{busy=false;}
 }
 const timer=setInterval(()=>poll(),2000);
 document.addEventListener('visibilitychange',()=>poll());
 window.addEventListener('online',()=>poll());
 window.addEventListener('wip-game-ready',()=>poll());
 poll();
})();
