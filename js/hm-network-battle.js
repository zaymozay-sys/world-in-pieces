'use strict';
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
 function timer(){
  if(!view||view.result)return;
  const seconds=Math.max(0,Math.ceil((view.deadlineMs-now())/1000));
  if(seconds===b.turnTimerLeft&&!el('turn-timer').hidden&&el('turn-timer').textContent)return;
  b.turnTimerLeft=seconds;
  b.renderTurnTimer();
 }
 function paint(v,animate){
  view=v;first=aim=null;noticeRevision=null;
  b.busy=true;b.turnSide=side(v.turn);
  b.buildBoard();b.grid=Array.from({length:6},()=>Array(6).fill(null));
  v.board.typ.forEach((ti,i)=>{
   if(ti===null||ti<0)return;
   const r=Math.floor(i/6),c=i%6;
   const tile=b.createTile({ti,type:GEM_TYPES[ti],value:v.board.val[i]},r,c);
   b.grid[r][c]=tile;
   if(v.board.runes?.[i]){tile.el.classList.add('on');tile.el.title='Резонанс рун';tile.el.style.outline='2px solid gold';}
  });
  for(const key of ['left','right']){
   const s=side(key),f=v.fighters[key],fac=Factions.LIST[f.faction];
   const unit=b.fighters[s];
   Object.assign(unit,f,{name:f.name||fac.hero,lvl:f.level,gear:{...Gear.emptyLoadout(),...f.equipment},gearBudget:1,
    shadowHero:{faction:f.faction,gender:f.gender||'m'},monsterId:null,elx:f.elixirs||{},buffs:[]});
   b.buildFighter(s);
   const panel=el('fighter-'+s);
   panel.querySelector('.avatar').innerHTML=Figures.avatar(Factions.heroKind(f.faction,f.gender||'m'),unit.gear);
   panel.querySelector('.hpbar i').style.width=(100*f.hp/f.max)+'%';
   panel.querySelector('.hptext').textContent=f.hp+' / '+f.max;
   panel.classList.toggle('active',key===v.turn&&!v.result);
   panel.querySelectorAll('.counter').forEach(n=>n.querySelector('b').textContent=f.counts[n.dataset.type]||0);
   document.querySelectorAll('.mc-'+s+' [data-type]').forEach(n=>n.querySelector('b').textContent=f.counts[n.dataset.type]||0);
   const ability=Factions.abilityFor(fac,true);
   const badge=panel.querySelector('.ability-line')||panel.querySelector('.badge');
   if(badge)badge.textContent=ability.name+' · '+f.charge;
  }
  if(animate)for(const e of v.effects?.events||[]){
   const name=({swap:'Обмен',spell:'Заклинание',faction:'Умение народа',hit:'Урон',heal:'Лечение',timeout:'Время вышло',end:'Бой завершён',extra:'Дополнительный ход',poison:'Яд'})[e.kind];
   if(name)b.logEvent(side(e.side||v.turn),name);
   if(e.kind==='hit'){el('fighter-'+side(e.side)).animate([{opacity:.6},{opacity:1}],250);Sound.hit?.(e.amount||1);}
  }
  bar.replaceChildren();
  const self=v.fighters[v.you],ability=Factions.abilityFor(Factions.LIST[self.faction],true);
  for(const k of [...(self.spells||[]),'faction']){
   const btn=document.createElement('button'),def=k==='faction'?ability:b.MAGICS[k];
   if(!def)continue;
   btn.className='magic '+k;btn.type='button';btn.dataset.network=k;
   btn.title=def.name+' — '+(def.tip||def.desc||'');btn.setAttribute('aria-label',def.name);
   btn.disabled=!turn();
   const art='spells/ability-'+ability.id;
   if(k==='faction'&&Art.has(art)){
    const img=document.createElement('img');img.className='magic-icon';img.src=Art.url(art);img.alt=def.name;btn.append(img);
   }else btn.innerHTML=b.spellIconHtml(k,'net-'+k);
   bar.append(btn);
  }
  el('turn-timer').hidden=!!v.result;
  el('restart').title='Вернуться в лобби';el('restart').textContent=v.result?'К реваншу':'В лобби';
  timer();label();b.fitBattleHeight();
 }
 async function sync(cmd){
  if(sending)return;
  sending=true;
  polling=!cmd&&!session?.retry();
  try{
   const pending=cmd||session?.retry();
   const data=pending?await api.command(pending):await api.status();
   if(!data.view)return lobby();
   const v=data.view;
   if(Number.isFinite(data.serverTimeMs))serverClock={time:data.serverTimeMs,at:performance.now()};
   if(view&&(view.matchId!==v.matchId||view.you!==v.you))return location.reload();
   if(!session)session=AuthoritativeLiveQA.create({...v,newRequestId:()=>crypto.randomUUID()});
   if(pending&&!session.receipt(data.receipt))return location.reload();
   const result=session.receive(v);
   if(!result.ok)throw Error(result.reason);
   if(!view||view.revision!==v.revision){
    try{paint(v,result.animate);}catch(error){view=null;console.error('HM arena render',error);throw error;}
   }
   delete status.dataset.offline;
   if(!aim&&first===null&&noticeRevision!==view.revision)label();
   bar.querySelectorAll('[data-network]').forEach(btn=>btn.disabled=!turn());
   if(data.reason||data.receipt?.ok===false)notice('Действие отклонено. Проверьте цель и запас камней.');
  }catch(e){
   queued=null;noticeRevision=null;
   if(e.status===401||e.message==='no-match')return lobby();
   status.dataset.offline='1';first=aim=down=null;
   bar.querySelectorAll('[data-network]').forEach(btn=>btn.disabled=true);
   message('Не удалось обновить бой. Повторяем подключение…');
   }finally{
   sending=polling=false;
   const q=queued;queued=null;
   if(q&&turn()&&q.revision===view.revision&&q.matchId===view.matchId)act(q.kind,q.payload);
   else if(q&&view&&!view.result&&!status.dataset.offline)notice('Состояние боя изменилось. Выберите действие заново.');
  }
 }
 function act(kind,payload){
  if(!turn()||queued)return;
  if(polling){queued={kind,payload,revision:view.revision,matchId:view.matchId};return;}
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
   if(first===null){first=i;return message('Выберите второй обсидиан или повторите выбор первого.');}
   return act('faction',{cells:first===i?[i]:[first,i]});
  }
  if(aim)return act('cast',{spell:aim,cell:i});
  if(first===null){first=i;return message('Выберите соседнюю клетку.');}
  act('swap',{a:first,b:i});
 }
 function cell(e){const p=b.cellFromEvent(e);return p?p.r*6+p.c:null;}
 board.style.touchAction='none';
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])window.addEventListener(type,e=>{
  if(!board.contains(e.target)&&down===null)return;
  e.stopImmediatePropagation();
  if(type==='pointerdown'){down=cell(e);board.setPointerCapture(e.pointerId);}
  if(type==='pointercancel')down=null;
  if(type==='pointerup'){
   const i=cell(e),from=down;down=null;
   if(i===null||from===null)return;
   if(!aim&&from!==i)first=from;
   pick(i);
  }
 },true);
 window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){first=aim=null;noticeRevision=null;if(view&&!status.dataset.offline)label();}
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey)e.stopImmediatePropagation();
 },true);
 window.addEventListener('click',e=>{
  if(!e.target.closest('main.game'))return;
  if(e.target.closest('#mute,#fullscreen,#log-wrap'))return;
  e.stopImmediatePropagation();e.preventDefault();
  if(e.target.closest('#restart'))return lobby();
  const k=e.target.closest('[data-network]')?.dataset.network;
  if(!k||queued||(sending&&!polling)||!turn())return;
  first=null;
  if(k==='faction'){
   const f=view.fighters[view.you].faction;
   if(f==='elf'){dir=aim===k?-dir:1;aim=k;return message('Левый верхний камень квадрата 2×2 '+(dir===1?'↻':'↺')+' · повторное нажатие меняет направление');}
   if(f==='dwarf'){aim=k;return message('Выберите обсидиан.');}
   return act('faction',{});
  }
  if(['fire','square','transmute','pierce','temper','chaos'].includes(k)){aim=k;return message('Выберите цель на поле.');}
  act('cast',{spell:k});
 },true);
 document.body.classList.remove('mode-map');document.body.classList.add('mode-battle');
 el('splash')?.remove();b.enterBattle();b.busy=true;b.stopTurnTimer();
 for(const id of ['hint','gear','bestiary','credits','timer-btn','more','bagbar'])el(id).hidden=true;
 message('Подключение к бою…');
 window.dispatchEvent(new Event('wip-game-ready'));
 sync();setInterval(()=>{if(!document.hidden&&!view?.result)sync();},1200);
 setInterval(timer,250);document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
 window.addEventListener('online',()=>sync());
 window.addEventListener('pageshow',e=>{if(e.persisted)sync()});
}
