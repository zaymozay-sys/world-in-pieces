'use strict';
// Validate the complete public trace against both snapshots before touching DOM.
// The array contains references to existing tiles, never a playable board.
function arenaFrames(tiles,v){
 const events=v.effects?.events;
 if(!events?.length||v.effects.revision!==v.revision||v.board.typ.includes(null))return [];
 const frames=[];
 for(const e of events){
  if(e.kind==='spell'&&e.changes?.length){
   const changed=[];
   for(const {index,type,value} of e.changes){
    if(!Number.isInteger(index)||index<0||index>=36)return [];
    const tile=type<0?null:{ti:type,value};
    changed.push({index,tile,old:tiles[index]});
    tiles[index]=tile;
   }
   frames.push({changed});
  }
  if(e.kind==='swap'||e.kind==='wave'){
   if(e.kind==='wave'){
    if(!e.cells?.length||!e.cells.every(i=>tiles[i]))return [];
    frames.push({pop:e.cells.map(i=>tiles[i])});
    for(const i of e.cells)tiles[i]=null;
   }
   for(const axis of e.kind==='swap'?['moves']:['down','right']){
    const moves=e[axis];
    if(!moves||axis==='moves'&&!moves.length)return [];
    if(!moves.length)continue;
    const frame=[];
    for(const {from,to,type,value} of moves){
     const tile=tiles[from],dx=to%6-from%6,dy=Math.floor(to/6)-Math.floor(from/6);
     if(!tile||tile.ti!==type||tile.value!==value||
       (axis==='down'?dx!==0||dy<=0:axis==='right'?dy!==0||dx<=0:Math.abs(dx)+Math.abs(dy)!==1))return [];
     tiles[from]=null;
     frame.push({tile,to});
    }
    for(const {tile,to} of frame){
     if(tiles[to])return [];
     tiles[to]=tile;
    }
    frames.push({moves:frame});
   }
  }
 }
 return tiles.every((t,i)=>(t?.ti??-1)===v.board.typ[i]&&(t?.value??0)===v.board.val[i])?frames:[];
}
async function animateArena(b,v){
 if(v.effects?.revision!==v.revision)return;
 if(document.hidden||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const frames=arenaFrames(b.grid.flat(),v);
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 for(const e of v.effects.events){
  const s=e.side===v.you?'left':'right';
  if(e.kind==='item')b.arenaItemFeedback(s,e);
  if(e.kind==='hit'&&e.counter)b.showFloat(s,'Контрудар!','ricochet');
  if(e.kind==='faction'){
   b.spellFeedback(s,({vow:'qaVow',resonance:'qaRune',wind:'qaWind',venom:'fang'})[e.ability]);
  }
  if(e.kind!=='spell')continue;
  b.spellFeedback(s,e.spell);
  if(e.spell==='heal')b.showRain(s);
  if(!frames.length||!e.changes?.length)continue;
  const indices=e.cells||e.changes.map(x=>x.index);
  for(const i of indices){
   const t=b.grid.flat()[i];
   if(!t)continue;
   if(['fire','square','pierce'].includes(e.spell))b.showFlame(t,0);
   else if(e.spell==='chaos')t.el.classList.add('chaos');
   else if(['temper','transmute','tide'].includes(e.spell))t.el.classList.add('morph');
  }
  if(e.spell!=='heal')await wait(550);
 }
 for(const {pop,moves,changed} of frames){
  if(document.hidden)break;
  if(changed){
   for(const {old,index,tile} of changed){
    old?.el.remove();
    if(!tile)continue;
    Object.assign(tile,b.createTile({...tile,type:GEM_TYPES[tile.ti]},Math.floor(index/6),index%6));
    tile.el.classList.add('arrive');
   }
   await wait(350);
   continue;
  }
  if(pop)for(const tile of pop)tile.el.classList.add('pop');
  else for(const {tile,to} of moves)b.setPos(tile,Math.floor(to/6),to%6);
  await new Promise(resolve=>setTimeout(resolve,pop?210:260));
  if(pop)for(const tile of pop)tile.el.remove();
 }
}
// The arena uses the main HM battle instance. Never call startGame, setTurn,
// playerMove or other offline reducers for a server snapshot.
function startHMArena(){
 const api=HMNetworkLobby.create(), b=MAIN_BATTLE, el=id=>document.getElementById(id);
 const lobby=()=>location.replace('/online/arena.html#return');
 const status=el('status'), board=el('board'), bar=el('spellbar');
 let session,view,sending=false,aim=null,first=null,down=null,dir=1;
 let serverClock=null,polling=false,queued=null,noticeRevision=null;
 const now=()=>serverClock?serverClock.time+performance.now()-serverClock.at:Date.now();
 const side=s=>s===view.you?'left':'right';
 const message=t=>{if(status.textContent!==t)status.textContent=t;};
 const notice=t=>{noticeRevision=view?.revision??null;message(t);};
 const turn=()=>!!view&&!status.dataset.offline&&view.turn===view.you&&!view.result&&now()<view.deadlineMs;
 const label=()=>message(view.result?(view.result.winner==='draw'?'Ничья':view.result.winner===view.you?'Победа':'Поражение'):turn()?'Ваш ход':'Ход противника');
 // Keep focus on the permanent cells, not on tiles replaced by each cascade.
 const cells=[];
 let marked,markedCell,barState,barFaction;
 function setupGrid(){
  const grid=board.querySelector('.cell-bg');
  grid.setAttribute('role','grid');
  grid.setAttribute('aria-label','Поле боя. Стрелки — перемещение, Enter или пробел — выбор, Escape — отмена.');
  status.setAttribute('aria-live','polite');
  cells.splice(0,cells.length,...grid.querySelectorAll('i'));
  for(let r=0;r<6;r++){
   const row=document.createElement('div');
   row.setAttribute('role','row');
   for(const cell of cells.slice(r*6,r*6+6)){
    cell.setAttribute('role','gridcell');
    cell.tabIndex=cell===cells[0]?0:-1;
    row.append(cell);
   }
   grid.append(row);
  }
 }
 function keyboard(e){
  const i=cells.indexOf(e.target);
  if(i<0||!view||view.result||e.ctrlKey||e.altKey||e.metaKey)return;
  const step={ArrowUp:-6,ArrowDown:6,ArrowLeft:-1,ArrowRight:1}[e.key];
  if(step){
   e.preventDefault();
   if(!cells[i+step]||step===1&&i%6===5||step===-1&&i%6===0)return;
   cells[i].tabIndex=-1;
   cells[i+step].tabIndex=0;
   cells[i+step].focus();
  }else if(e.key==='Enter'||e.key===' '){
   e.preventDefault();
   if(!e.repeat)pick(i);
  }
 }
 function highlight(i){
  markedCell?.setAttribute('aria-selected','false');
  markedCell=cells[i];
  markedCell?.setAttribute('aria-selected','true');
  marked?.classList.remove('selected');
  marked=i==null?null:b.grid?.[Math.floor(i/6)]?.[i%6]?.el;
  marked?.classList.add('selected');
 }
 function spells(){
  const active=turn(),f=view.fighters[view.you];
  const state=[view.revision,active,f.faction,aim,status.dataset.offline,now()>=view.deadlineMs].join('/');
  if(state===barState)return;
  if(f.bag&&b.renderBag){
   b.renderBag({bag:f.bag,active:active&&!aim,blocked:new Set(f.blockedItems||[])});
  }
  const ability=Factions.abilityFor(Factions.LIST[f.faction],true);
  if(barFaction!==f.faction){
   b.buildSpellbar();
   for(const btn of bar.querySelectorAll('button.magic')){
    const k=btn.dataset.kind;
    btn.dataset.network=k;
    delete btn.dataset.key;
    if(k==='faction'&&Art.has('spells/ability-'+ability.id)){
     const img=document.createElement('img');
     img.className='magic-icon';img.src=Art.url('spells/ability-'+ability.id);img.alt=ability.name;
     btn.append(img);
    }else btn.innerHTML=b.spellIconHtml(k,'net-'+k);
   }
   barFaction=f.faction;
  }
  for(const btn of bar.querySelectorAll('[data-network]')){
   const k=btn.dataset.network,fac=k==='faction',def=fac?ability:b.MAGICS[k];
   const cost=fac?Factions.CHARGE:b.magicCostOf('left',k);
   const reasons=[];
   if(!active)reasons.push(view.result?'Бой завершён':status.dataset.offline?'Нет связи':now()>=view.deadlineMs?'Время вышло':'Ход противника');
   if(fac){
    if(f.factionUsed)reasons.push('Уже использовано в этом ходу');
    if(f.charge<cost)reasons.push('Недостаточно заряда');
   }else if(k==='lightning'&&f.magic){
    if(f.magicCommitted)reasons.push('Молнию уже нельзя отменить');
   }else{
    const level=Balance.spellUnlock[k]||1;
    if(f.level<level)reasons.push('С уровня '+level);
    else if(k!=='strike'&&f.spells&&!f.spells.includes(k))reasons.push('Не экипировано');
    if(['ruby','sapphire','emerald'].some(t=>(f.counts[t]||0)<cost))reasons.push('Недостаточно камней');
    if(f.magic&&!['transmute','pierce'].includes(k))reasons.push('Активна молния');
    if(k==='fury'&&!view.board.typ.includes(null)&&Engine.dominantType(view.board.typ,view.board.val)!==GEM_TYPES.indexOf(Factions.LIST[f.faction].gem))reasons.push('На поле не преобладает цвет вашего народа');
    if(k==='heal'&&f.hp>=f.max)reasons.push('Полное здоровье');
    if(!Combat.preparedSpellAvailable(b.fighters.left,k))reasons.push('Подготовка недоступна');
   }
   btn.title=[def.name,def.tip||def.desc,fac?'Заряд '+f.charge+'/'+cost:'Каждого цвета по '+cost,...reasons].filter(Boolean).join(' · ');
   btn.setAttribute('aria-label',btn.title);
   btn.setAttribute('aria-disabled',String(!!reasons.length));
   btn.style.opacity=reasons.length?'.45':'';
   btn.classList.toggle('ready',!reasons.length);
   btn.classList.toggle('on',aim===k||k==='lightning'&&!!f.magic);
  }
  barState=state;
 }
 function connectionLost(){
  status.dataset.offline='1';
  el('turn-timer').hidden=true;
  status.setAttribute('title','Связь прервана. Бой восстановится автоматически.');
 }
 function timer(){
  if(!view||view.result||status.dataset.offline)return;
  const seconds=Math.max(0,Math.ceil((view.deadlineMs-now())/1000));
  if(seconds===b.turnTimerLeft&&!el('turn-timer').hidden&&el('turn-timer').textContent)return;
  b.turnTimerLeft=seconds;
  b.renderTurnTimer();
  el('turn-timer').dataset.urgent=seconds<=10?'yes':'no';
  if(!seconds){spells();if(!status.dataset.offline)message("Время вышло");}
 }
 function paint(v,animate){
  const previous=view;highlight(null);
  view=v;first=aim=down=null;noticeRevision=null;
  const moves=el('moves');
  if(moves){
   moves.textContent=Number.isSafeInteger(v.moves)&&v.moves>=0?String(v.moves):'–';
   moves.title='Обмены камней обоих игроков, включая штрафные';
  }
  b.busy=true;b.turnSide=side(v.turn);
  board.classList.toggle('enemy-turn',v.turn!==v.you||!!v.result);
  const rebuild=!previous||animate&&v.effects?.events?.some(e=>e.changes?.length)||JSON.stringify(previous.board)!==JSON.stringify(v.board);
  if(rebuild){
  if(!previous){b.buildBoard();setupGrid();}
  else board.querySelectorAll('.tile').forEach(n=>n.remove());
  b.grid=Array.from({length:6},()=>Array(6).fill(null));
  v.board.typ.forEach((ti,i)=>{
   const name=ti===null?'Закрыто':ti<0?'Пусто':GEM_NAMES[GEM_TYPES[ti]]+' ×'+v.board.val[i]+(v.board.runes?.[i]?', руна':'');
   cells[i]?.setAttribute('aria-label',`Строка ${Math.floor(i/6)+1}, столбец ${i%6+1}. ${name}`);
   if(ti===null||ti<0)return;
   const r=Math.floor(i/6),c=i%6;
   const tile=b.createTile({ti,type:GEM_TYPES[ti],value:v.board.val[i]},r,c);
   if(animate&&previous.board.typ[i]===-1&&!v.effects.events.some(e=>e.kind==='wave'||e.kind==='swap'))tile.el.classList.add('arrive');
   b.grid[r][c]=tile;
   if(v.board.runes?.[i]){tile.el.classList.add('on');tile.el.title='Резонанс рун';tile.el.style.outline='2px solid gold';}
  });
  }
  for(const key of ['left','right']){
   const s=side(key),f=v.fighters[key],fac=Factions.LIST[f.faction];
   const unit=b.fighters[s];
   Object.assign(unit,f,{name:f.name||fac.hero,lvl:f.level,gear:{...Gear.emptyLoadout(),...f.equipment},gearBudget:1,
    shadowHero:{faction:f.faction,gender:f.gender||'m'},monsterId:null,elx:f.elixirs||{},elxUsed:f.elxUsed||{},itemsUsed:Object.fromEntries((f.itemsUsed||[]).map(k=>[k,true])),buffs:[]});
   const panel=el('fighter-'+s),old=previous?.fighters[key];
   if(!old){
    b.buildFighter(s);
    const face=v.faces?.[key];
    panel.querySelector('.avatar').innerHTML=window.HMFaces?.valid(face)?window.HMFaces.svg(face):Figures.avatar(Factions.heroKind(f.faction,f.gender||'m'),unit.gear);
   }
   panel.classList.toggle('active',key===v.turn&&!v.result);
   const changed=Object.keys(f.counts).filter(k=>old?.counts[k]!==f.counts[k]);
   if(!old||changed.length)b.paintCounters(s,animate?changed:[]);
   if(animate&&old&&old.hp!==f.hp){
    const delta=f.hp-old.hp;
    if(delta>0){if(!v.effects.events.some(e=>e.kind==='item'&&e.side===key))b.showFloat(s,'+'+delta,'heal');}
    else {b.showDamage(s,-delta);Sound.hit?.(-delta);}
   }
   const ability=Factions.abilityFor(fac,true);
   const badge=panel.querySelector('.ability-line')||panel.querySelector('.badge');
   if(badge)badge.textContent=ability.name+' · '+f.charge;
  }
  b.paintHealth();
  b.renderElxBadges?.();
  b.renderEnemyElx?.();
  if(animate)for(const e of v.effects?.events||[]){
   const name=({swap:'Обмен',spell:'Заклинание',faction:'Умение народа',hit:'Урон',heal:'Лечение',timeout:'Время вышло',end:'Бой завершён',extra:'Дополнительный ход',poison:'Яд'})[e.kind];
   if(name)b.logEvent(side(e.side||v.turn),name);
   if(e.kind==='wave'&&e.step>1)b.showFloat(side(e.side),'Каскад ×'+e.step,'cascade');
  }
  el('turn-timer').hidden=!!v.result;
  el('restart').title='Вернуться в лобби';el('restart').textContent=v.result?'К реваншу':'В лобби';
  timer();label();spells();if(!previous)b.fitBattleHeight();
  if(v.result){
   pause();
   for(const cell of cells)cell.tabIndex=-1;
   const outcome=document.createElement('div');
   outcome.id='arena-result';
   outcome.setAttribute('role','status');
   outcome.textContent=status.textContent;
   outcome.style.cssText='position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:30;pointer-events:none;white-space:nowrap;color:#ffe5a1;background:#20150bf5;border:2px solid #cda65e;border-radius:12px;padding:.35em .7em;font:bold clamp(18px,5vw,36px) Georgia,serif;box-shadow:0 4px 22px #0009';
   const back=document.createElement('button');
   back.id='arena-return';back.type='button';back.textContent='В лобби';
   back.style.cssText='display:block;pointer-events:auto;margin:10px auto 0;padding:8px 16px;font:600 16px Georgia,serif;color:#fff3c4;border:1px solid #cda65e;border-radius:6px;background:#553514;cursor:pointer';
   const detail=document.createElement('small');
   detail.textContent='Итоги — в истории боёв';
   outcome.dataset.verdict=v.result.winner==='draw'?'draw':v.result.winner===v.you?'win':'loss';
   const actions=document.createElement('div');
   actions.className='duel-actions';actions.append(back);
   if(api.rematch){
    const again=document.createElement('button');
    again.id='arena-rematch';again.type='button';again.textContent='Реванш';
    actions.append(again);
   }
   outcome.append(actions,detail);
   if(api.history&&v.matchId)api.history().then(({items})=>{
    const item=items.find(i=>i.matchId===v.matchId);
    if(!item)return;
    const {stats,series}=item;
    const report=document.createElement('small');
    report.textContent=[Number.isInteger(item.moves)&&'Ходов '+item.moves,
     stats&&'Магия '+stats.casts,stats&&'Потери ХП врага '+stats.damage,
     stats&&'Восстановлено ХП '+stats.heal,series&&'Встречи В–П–Н · '+series.win+'–'+series.loss+'–'+series.draw].filter(Boolean).join(' · ');
    outcome.append(report);
    const rating=item.rating;
    const points=rating&&Number.isFinite(rating.elo)&&Number.isFinite(rating.delta)
     ?'Рейтинг '+rating.elo+' ('+(rating.delta>0?'+':'')+rating.delta+')'
     :rating===null?'Вне зачёта':'';
    const league=n=>['Странник','Ратник','Воин','Ветеран','Мастер','Магистр','Чемпион','Властитель','Легенда','Бессмертный'][Math.min(9,Math.max(0,Math.floor(n/200)-3))];
    const changed=rating&&Number.isFinite(rating.delta)&&league(rating.elo)!==league(rating.elo-rating.delta);
    detail.textContent=[changed&&('Новая лига · '+league(rating.elo)),item.number&&'№ '+Number(item.number),points].filter(Boolean).join(' · ')||detail.textContent;
   }).catch(()=>{});
   board.append(outcome);
  }
 }
 let failures=0,retryAt=0,disconnected=globalThis.navigator?.onLine===false,connection=0;
 function markOffline(){
  queued=first=aim=down=null;noticeRevision=null;connectionLost();
  highlight(null);if(view)spells();message('Нет сети · ждём');
 }
 let introduced=false,fullAt=0;
 function introduce(v,honor){
  if(introduced||!honor||v.result||v.moves>1)return;
  introduced=true;
  const banner=document.createElement('div');
  banner.id='duel-intro';
  for(const k of [v.you,v.you==='left'?'right':'left']){
   const f=v.fighters[k],card=document.createElement('div'),name=document.createElement('strong');
   const portrait=el('fighter-'+side(k)).querySelector('.avatar').cloneNode(true);
   name.textContent=f.name;
   card.append(portrait,name,'Ур. '+f.level+' · ✦ '+honor[k]);
   banner.append(card);
  }
  board.append(banner);
  const dismiss=()=>{banner.remove();window.removeEventListener('pointerdown',dismiss,true)};
  window.addEventListener('pointerdown',dismiss,true);
  setTimeout(dismiss,1800);
 }
 async function sync(cmd){
  if(!cmd&&document.hidden)return;
  if(disconnected||globalThis.navigator?.onLine===false){
   if(!status.dataset.offline)markOffline();
   return;
  }
  if(!cmd&&performance.now()<retryAt)return;
  const startedOn=connection;
  if(sending||view?.result)return;
  sending=true;
  polling=!cmd&&!session?.retry();
  try{
   const pending=cmd||session?.retry();
   const known=!pending&&view&&!status.dataset.offline&&fullAt&&performance.now()-fullAt<12000?
    [view.matchId,view.revision,view.you].join(':'):undefined;
   const data=pending?await api.command(pending):await api.status(known);
   if(data.unchanged&&known){
    if(startedOn!==connection)return;
    if(Number.isFinite(data.serverTimeMs))serverClock={time:data.serverTimeMs,at:performance.now()};
    failures=retryAt=0;timer();return;
   }
   if(!data.view)return lobby();
   const v=data.view;
   if(Number.isFinite(data.serverTimeMs))serverClock={time:data.serverTimeMs,at:performance.now()};
   if(view&&(view.matchId!==v.matchId||view.you!==v.you))return location.reload();
   if(!session)session=AuthoritativeLiveQA.create({...v,newRequestId:()=>crypto.randomUUID()});
   if(pending&&!session.receipt(data.receipt))return location.reload();
   const result=session.receive(v);
   if(result.reason==='stale-view')return;
   if(!result.ok)throw Error(result.reason);
   if(!known&&!pending)fullAt=performance.now();
   const drift=view&&v.revision===view.revision&&(
    v.turn!==view.turn||
    JSON.stringify([v.board,v.fighters])!==JSON.stringify([view.board,view.fighters]));
   if(view&&v.revision===view.revision&&Number.isFinite(v.deadlineMs))view.deadlineMs=v.deadlineMs;
   if(drift){view=null;queued=null;first=aim=down=null;}
   if(!view||view.revision!==v.revision){
    if(!v.result&&v.turn===v.you&&view?.turn!==v.you){
     try{if(window.localStorage.getItem('hm-vibration')==='1')navigator.vibrate?.(60);}catch{}
    }
    if(result.animate){
     polling=false;first=aim=down=null;highlight(null);
     try{await animateArena(b,v);}catch(error){console.warn('HM motion skipped',error);}
    }
    try{paint(v,result.animate&&!!view&&v.effects?.revision===v.revision);}catch(error){view=null;console.error('HM arena render',error);throw error;}
   }
   // A response already in flight when the browser went offline may still arrive.
   if(startedOn!==connection&&!view.result){markOffline();return;}
   failures=retryAt=0;
   if(v.result||v.moves>1)el('duel-intro')?.remove();
   introduce(v,data.honor);
   if(status.dataset.offline){
    delete status.dataset.offline;
    status.setAttribute('title','');
    timer();
   }
   if(!aim&&first===null&&noticeRevision!==view.revision)label();
   spells();
   if(data.reason==='inventory-changed')notice('Сохранение изменилось. Расходник не списан. Обновите инвентарь после боя.');
   else if(data.reason||data.receipt?.ok===false)notice('Действие отклонено. Проверьте цель и запас камней.');
  }catch(e){
   queued=null;noticeRevision=null;
   if(e.status===401||e.message==='no-match')return lobby();
   if(startedOn!==connection)return;
   // Keep the session's pending command and its original request ID.
   failures++;
   if(failures>1)retryAt=performance.now()+Math.min(9000,1200*2**Math.min(3,failures-1))+Math.random()*350;
   connectionLost();first=aim=down=null;
   highlight(null);if(view)spells();
   message('Идёт подключение…');
   }finally{
   sending=polling=false;
   if(startedOn!==connection&&!disconnected&&!document.hidden&&!view?.result)sync();
   const q=queued;queued=null;
   if(q&&turn()&&q.revision===view.revision&&q.matchId===view.matchId)act(q.kind,q.payload);
   else if(q&&view&&!view.result&&!status.dataset.offline)notice('Состояние боя изменилось. Выберите действие заново.');
  }
 }
 function act(kind,payload){
  highlight(null);
  if(!turn()||queued)return;
  if(polling){first=aim=null;queued={kind,payload,revision:view.revision,matchId:view.matchId};return;}
  if(sending)return;
  const cmd=session.command(kind,payload);
  aim=first=null;noticeRevision=null;
  if(cmd)sync(cmd);else notice('Проверьте выбранные клетки.');
 }
 function pick(i){
  if(i==null||!turn()||queued||(sending&&!polling))return;
  const faction=view.fighters[view.you].faction;
  if(aim==='faction'&&faction==='elf')return act('faction',{cell:i,dir});
  if(aim==='faction'&&faction==='dwarf'){
   if(first===null){first=i;highlight(i);return message('Выберите второй обсидиан или повторите выбор первого.');}
   return act('faction',{cells:first===i?[i]:[first,i]});
  }
  if(aim)return act('cast',{spell:aim,cell:i});
  if(first===i){first=null;highlight(null);return label();}
  if(first===null){first=i;highlight(i);return message('Ваш ход · Выберите соседнюю клетку.');}
  act('swap',{a:first,b:i});
 }
 function cell(e){const p=b.cellFromEvent(e);return p?p.r*6+p.c:null;}
 board.style.touchAction='none';
 let activePointer=null;
 function resetGesture(){activePointer=null;down=first=aim=null;highlight(null);}
 window.addEventListener('blur',resetGesture);
 // Keep the visible part of each tool strip when its scroll axis changes.
 const positions=new Map();
 for(const id of ['spellbar','bagbar']){
  const strip=el(id);
  strip?.addEventListener?.('scroll',()=>{
   const w=strip.scrollWidth-strip.clientWidth,h=strip.scrollHeight-strip.clientHeight;
   if(w>1||h>1)positions.set(id,w>=h?strip.scrollLeft/w:strip.scrollTop/h);
  },{passive:true});
 }
 window.addEventListener('orientationchange',()=>{
  resetGesture();
  const saved=new Map(positions);
  setTimeout(()=>saved.forEach((ratio,id)=>{
   const strip=el(id);
   if(strip){
    strip.scrollLeft=ratio*(strip.scrollWidth-strip.clientWidth);
    strip.scrollTop=ratio*(strip.scrollHeight-strip.clientHeight);
   }
  }),180);
 });
 if(window.visualViewport){
  const fit=()=>board.style.setProperty('--duel-height',window.visualViewport.height+'px');
  window.visualViewport.addEventListener('resize',fit);
  fit();
 }
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])window.addEventListener(type,e=>{
  if(e.isPrimary===false||activePointer!==null&&e.pointerId!==activePointer)return;
  if(view?.result||!board.contains(e.target)&&down===null)return;
  e.stopImmediatePropagation();
  if(type==='pointerdown'){activePointer=e.pointerId;down=cell(e);if(turn()&&!aim&&!queued&&(!sending||polling))highlight(down);board.setPointerCapture(e.pointerId);}
  if(type==='pointercancel'){resetGesture();}
  if(type==='pointerup'){
   activePointer=null;
   const i=cell(e),from=down;down=null;
   if(i===null||from===null){highlight(first);return;}
   if(!aim&&from!==i)first=from;
   pick(i);
  }
 },true);
 window.addEventListener('keydown',e=>{
  keyboard(e);
  if(e.key==='Escape'){highlight(null);first=aim=null;noticeRevision=null;if(view&&!status.dataset.offline){label();spells();}}
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey)e.stopImmediatePropagation();
 },true);
 window.addEventListener('click',e=>{
  if(!e.target.closest('main.game'))return;
  if(window.HMCall?.blocked?.(e)){e.stopImmediatePropagation();e.preventDefault();return;}
  if(e.target.closest('#mute,#fullscreen,#log-wrap,#dock-menu,.bag-arrow'))return;
  e.stopImmediatePropagation();e.preventDefault();
  const again=e.target.closest('#arena-rematch');
  if(again){
   if(!again.disabled&&view?.result){
    again.disabled=true;
    api.rematch(view.matchId).then(d=>d.state==='matched'?location.reload():lobby()).catch(()=>{
     again.textContent='Недоступен';
    });
   }
   return;
  }
  if(e.target.closest('#restart,#arena-return'))return lobby();
  const item=e.target.closest('#bagbar [data-elx],#bagbar [data-item]');
  if(item){
   const key=item.dataset.elx||item.dataset.item;
   if(!item.disabled&&!aim&&turn()&&view.fighters[view.you].bag?.[key]>0)act('item',{key});
   return;
  }
  const button=e.target.closest('[data-network]');
  if(button?.getAttribute('aria-disabled')==='true'){
   if(!el('arena-description')){
    const dialog=document.createElement('dialog');
    dialog.id='arena-description';dialog.textContent=button.title;
    dialog.style.maxWidth='min(80vw,28em)';
    const close=document.createElement('button');close.textContent='Закрыть';
    close.onclick=()=>dialog.close();dialog.append(document.createElement('br'),close);
    dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
   }
   return;
  }
  const k=button?.dataset.network;
  if(!k||queued||(sending&&!polling)||!turn())return;
  highlight(null);first=null;
  if(k==='faction'){
   const f=view.fighters[view.you].faction;
   if(f==='elf'){dir=aim===k?-dir:1;aim=k;return message('Левый верхний камень квадрата 2×2 '+(dir===1?'↻':'↺')+' · повторное нажатие меняет направление');}
   if(f==='dwarf'){aim=k;return message('Выберите обсидиан.');}
   return act('faction',{});
  }
  if(['fire','square','transmute','pierce','temper','chaos'].includes(k)){aim=k;return message('Выберите цель на поле.');}
  act('cast',{spell:k});
 },true);
 document.body.classList.remove('mode-map');document.body.classList.add('mode-battle','hm-arena');
 el('splash')?.remove();b.enterBattle();b.busy=true;b.stopTurnTimer();
 for(const id of ['hint','gear','bestiary','credits','timer-btn','more' ])el(id).hidden=true;
 message('Подключение к бою…');
 window.dispatchEvent(new Event('wip-game-ready'));
 let pollId,timerId;
 function pause(){
  resetGesture();
  clearInterval(pollId);clearInterval(timerId);
  pollId=timerId=undefined;
 }
 function resume(){
  if(document.hidden||view?.result||pollId!==undefined)return;
  retryAt=fullAt=0;
  let skip=false;
  pollId=setInterval(()=>{
   const waiting=view&&!turn()&&!status.dataset.offline&&!session?.retry()&&view.deadlineMs-now()>5000;
   if(waiting&&!skip){skip=true;return;}
   skip=false;
   sync();
  },1200);
  timerId=setInterval(timer,250);
  sync();
 }
 document.addEventListener('visibilitychange',()=>document.hidden?pause():resume());
 window.addEventListener('pagehide',pause);
 window.addEventListener('offline',()=>{
  if(view?.result)return;
  resetGesture();disconnected=true;connection++;markOffline();
 });
 window.addEventListener('online',()=>{disconnected=false;retryAt=fullAt=0;if(!document.hidden)sync()});
 globalThis.navigator?.connection?.addEventListener?.('change',()=>{
  if(document.hidden||view?.result||navigator.onLine===false)return;
  disconnected=false;retryAt=fullAt=0;
  if(!sending)sync();
 });
 window.addEventListener('pageshow',e=>{
  if(e?.persisted){disconnected=globalThis.navigator?.onLine===false;retryAt=0;pause();}
  resume();
 });
 resume();
}
