'use strict';
// QA only: existing HM CSS/SVG; authoritative snapshots, no local combat or profile mutation.
(()=>{
 const $=id=>document.getElementById(id), board=$('board'), status=$('status'), bar=$('spellbar');
 const layout=()=>{document.body.classList.toggle("phone",Math.min(innerWidth,innerHeight)<=520||(innerWidth<=1100&&innerHeight>=innerWidth*1.15));document.body.style.setProperty("--u",String(Math.max(.8,Math.min(3,innerHeight/390)).toFixed(3)));if(board.dataset.revision)requestAnimationFrame(HMView.refresh);};layout();window.addEventListener("resize",layout);
 const lobbyMode=location.pathname==='/qa/lobby';
 const lobby=$('qa-lobby'),arena=document.querySelector('.arena');
 if(lobbyMode){arena.hidden=true;lobby.hidden=false;}
 const names={human:'Люди',dwarf:'Гномы',elf:'Эльфы',lizard:'Ящеры'};
 const spells={strike:['Удар',strikeIcon],fire:['Огненный крест',fireIcon],lightning:['Шаровая молния',magicIcon],heal:['Целебный дождь',healIcon],tide:['Прилив',tideIcon],square:['Захват',squareIcon],transmute:['Превращение',transmuteIcon],pierce:['Выпад',pierceIcon],mirror:['Зеркало',mirrorIcon],sacrifice:['Жертва',sacrificeIcon],temper:['Закалка',furyIcon],fury:['Кулак ярости',furyIcon],chaos:['Хаос',chaosIcon]};
 const targets=new Set(['fire','square','transmute','pierce','temper','chaos']);
 let client=null,token='',running=false,connected=false,selection=null,aim=null,lastRevision=-1,epoch=0,drag=null,suppressClick=false;
 const art=new Set(["art/gems/board.webp","art/gems/emerald.webp","art/gems/onyx.webp","art/gems/ruby.webp","art/gems/sapphire.webp","art/heroes/dwarf-m-portrait.webp","art/heroes/elf-m-portrait.webp","art/heroes/human-m-portrait.webp","art/heroes/lizard-m-portrait.webp","art/spells/chaos.webp","art/spells/fire.webp","art/spells/fury.webp","art/spells/heal.webp","art/spells/lightning.webp","art/spells/mirror.webp","art/spells/pierce.webp","art/spells/sacrifice.webp","art/spells/square.webp","art/spells/strike.webp","art/spells/temper.webp","art/spells/tide.webp","art/spells/transmute.webp","art/ui/bg-arena.webp"]);
 function artImage(key,alt=''){const path='art/'+key+'.webp';if(!art.has(path))return null;const img=document.createElement('img');img.src='/'+path;img.alt=alt;img.draggable=false;return img;}
 function gemArt(gem,type){const img=artImage('gems/'+type);if(img)gem.append(img);else gem.innerHTML=GEM_SVG[type];}
 const other=s=>s==='left'?'right':'left';
 const tactical=v=>/^hm-tactical-offline-(flat|progress)-1$/.test(v?.ruleId||'');
 const tacticalCatalog={"human":{"id":"vow","name":"Клятва возмездия","en":"Vow of Retribution","desc":"Поглощает часть урона от обычных ударов после защиты. Следующий обычный удар героя возвращает накопленный урон с усилением. Яд и прямой урон не накапливаются.","enDesc":"Absorbs part of the damage from ordinary attacks after mitigation. The hero's next ordinary attack returns the stored damage with a bonus. Poison and direct damage are not stored."},"dwarf":{"id":"resonance","name":"Резонанс рун","en":"Rune Resonance","desc":"Отмечает один или два существующих обсидиана. Руны перемещаются вместе с камнями. Соберите отмеченные камни, чтобы нанести дополнительный урон; два в одном каскадном шаге дают резонанс. Соперник может обезвредить руны.","enDesc":"Marks one or two existing obsidian gems. Runes move with their gems. Collect marked gems for bonus damage; collecting both in the same cascade step creates resonance. Your opponent can defuse them."},"elf":{"id":"wind","name":"Лесной ветер","en":"Forest Wind","desc":"Поворачивает выбранный квадрат 2×2 на 90° в любую сторону. Длинная комбинация может дать одно дополнительное действие. Применяется один раз до передачи хода сопернику; не приносит эликсиров и свитков.","enDesc":"Rotates a selected 2×2 square by 90° in either direction. A long match can grant one extra action. Usable once before the opponent's turn; grants no potions or scrolls."},"lizard":{"id":"venom","name":"Ядовитый укус","en":"Venomous Bite","desc":"Отравляет противника: в начале его хода яд наносит урон. До трёх независимых слоёв, каждый действует три хода. Урон растёт с уровнем и Силой.","enDesc":"Poisons the opponent, dealing damage at the start of their turn. Up to three independent layers, each lasting three turns. Damage scales with level and power."}};
 const tacticalNames=Object.fromEntries(Object.entries(tacticalCatalog).map(([f,a])=>[f,a.name]));
 const windCells=i=>[i,i+1,i+7,i+6];
 const windValid=(v,i)=>i>=0&&i<30&&i%6!==5&&windCells(i).every(k=>Number.isInteger(v.board.typ[k])&&v.board.typ[k]>=0&&v.lockCol!==k%6&&!v.veiled?.includes(k));
 const can=()=>{const v=client?.view();return !!(connected&&v&&!v.result&&v.turn===v.you&&!client.retry());};
 const msg=s=>{$('qa-message').textContent=s;};
 let effectTimer=null;
 function animateNational(v,events){
  if(!tactical(v))return;
  const fx=[];for(const e of events){
   if(!['left','right'].includes(e.side))continue;
   if(e.kind==='faction'&&['vow','resonance','wind'].includes(e.ability))fx.push({kind:e.ability,side:e.side,cells:e.cells,dir:e.dir});
   if(e.kind==='rune-wave'&&e.triggered)fx.push({kind:e.resonated?'rune-resonance':'rune-hit',side:other(e.side)});
   if(e.kind==='hit'&&Array.isArray(e.vow))for(const h of e.vow)if(['vow-guard','vow-counter'].includes(h.kind))fx.push({kind:h.kind,side:other(e.side),amount:h.amount});
  }
  if(!fx.length)return;
  board.dataset.nationalFxRevision=String(v.revision);board.dataset.nationalFxKinds=fx.map(e=>e.kind).join(',');
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  for(const e of fx.slice(0,6)){
   const area=e.kind==='resonance'||e.kind==='wind';
   if(area&&(!Array.isArray(e.cells)||!e.cells.length||e.cells.length>(e.kind==='wind'?4:2)||!e.cells.every(i=>Number.isInteger(i)&&i>=0&&i<36)||e.kind==='wind'&&(e.cells.length!==4||![-1,1].includes(e.dir))))continue;
   const rects=area?e.cells.map(i=>board.querySelector('.qa-cell[data-cell="'+i+'"]').getBoundingClientRect()):[$('fighter-'+(e.side===v.you?'left':'right')).getBoundingClientRect()];
   const targets=e.kind==='wind'?[{left:Math.min(...rects.map(r=>r.left)),top:Math.min(...rects.map(r=>r.top)),right:Math.max(...rects.map(r=>r.right)),bottom:Math.max(...rects.map(r=>r.bottom))}]:rects;
   for(const r of targets){if(r.right-r.left<1||r.bottom-r.top<1)continue;
    const n=document.createElement('div');n.className='qa-national-fx';n.dataset.kind=e.kind;n.setAttribute('aria-hidden','true');Object.assign(n.style,{left:r.left+'px',top:r.top+'px',width:(r.right-r.left)+'px',height:(r.bottom-r.top)+'px'});
    if(e.kind!=='wind'){const img=document.createElement('img');img.alt='';img.src='/art/spells/ability-'+(e.kind.startsWith('vow')?'vow':'resonance')+'.webp';n.append(img);}
    if(!area){const label=document.createElement('b');label.textContent=({vow:'Клятва возмездия','vow-guard':'Поглощение','vow-counter':'Возмездие','rune-resonance':'Резонанс','rune-hit':'Руна'})[e.kind]+(Number.isSafeInteger(e.amount)?' · '+e.amount:'');n.append(label);}
    document.body.append(n);
    const motion=e.kind==='wind'?[{opacity:0,transform:'scale(.8) rotate(0deg)'},{opacity:.95,offset:.22},{opacity:0,transform:'scale(1.12) rotate('+e.dir*180+'deg)'}]:[{opacity:0,transform:'scale(.76)'},{opacity:.95,transform:'scale(1.02)',offset:.25},{opacity:0,transform:'scale(1.12)'}];
    try{n.animate(motion,{duration:e.kind==='wind'?630:850,easing:'ease-out'}).finished.catch(()=>{}).finally(()=>n.remove());}catch{n.remove();}
   }
  }
 }
 function showEffects(v){
  if(v.effects?.revision!==v.revision)return;
  const events=v.effects.events,notice=$('qa-effect-notice');animateNational(v,events);
  const label=e=>e.kind==='spell'||e.kind==='spell-cancel'?(spells[e.spell]?.[0]||'Магия')+(e.kind==='spell-cancel'?' — отмена':''):e.kind==='faction'?({banner:'Боевой стяг',hammer:'Рунный молот',growth:'Дикий рост',venom:'Ядовитый укус',vow:'Клятва возмездия',resonance:'Резонанс рун',wind:'Лесной ветер'})[e.ability]:({'rune-wave':'Срабатывание рун','wind-haste':'Лесной ветер: дополнительный ход',extra:'Дополнительный ход',timeout:'Время вышло',poison:'Действие яда',heal:'Исцеление',end:v.result?.winner==='draw'?'Ничья':v.result?.winner===v.you?'Победа':'Поражение', 'invalid-swap':'Ошибка хода'})[e.kind];
  const waves=events.filter(e=>e.kind==='wave');
  const titles=events.map(label).filter(Boolean);
  if(waves.length>1)titles.push('Каскад ×'+waves.length);
  notice.textContent=[...new Set(titles)].join(' · ');
  notice.dataset.effectRevision=String(v.revision);
  notice.dataset.waves=String(waves.length);
  notice.dataset.kinds=events.map(e=>e.kind).join(',');
  if(effectTimer)clearTimeout(effectTimer);
  effectTimer=setTimeout(()=>{notice.textContent='';},1600);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let delay=0,tracks=0;
  function moveGhost(m,at){
   if(reduce||tracks>=144)return;
   const ghost=document.createElement('div');ghost.className='qa-moving-gem';ghost.setAttribute('aria-hidden','true');ghost.style.left=m.from%6*100/6+'%';ghost.style.top=Math.floor(m.from/6)*100/6+'%';
   ghost.style.setProperty('--dx',(m.to%6-m.from%6)*100+'%');ghost.style.setProperty('--dy',(Math.floor(m.to/6)-Math.floor(m.from/6))*100+'%');ghost.style.animationDelay=at+'ms';
   gemArt(ghost,GEM_TYPES[m.type]);if(m.value>1){const mult=document.createElement('span');mult.className='mult x'+m.value;mult.textContent='x'+m.value;ghost.append(mult);}
   board.append(ghost);tracks++;ghost.addEventListener('animationend',()=>ghost.remove(),{once:true});
  }
  const swap=events.find(e=>e.kind==='swap');
  if(swap?.moves?.length){for(const m of swap.moves)moveGhost(m,0);delay+=170;}
  for(const w of waves.slice(0,4)){
   if(!reduce)for(const cell of w.cells||[]){
    const mark=document.createElement('i');mark.className='qa-wave-flash';mark.style.left=(cell%6)*100/6+'%';mark.style.top=Math.floor(cell/6)*100/6+'%';mark.style.animationDelay=delay+'ms';board.append(mark);mark.addEventListener('animationend',()=>mark.remove(),{once:true});
   }
   delay+=110;
   for(const axis of ['down','right'])if(w[axis]?.length){for(const m of w[axis])moveGhost(m,delay);delay+=170;}
  }
  notice.dataset.motionTracks=String(tracks);
 }
 // Local aiming only changes selection affordances, not the server-owned board
 // or the focused input element. A new revision still replaces the whole view.
 function updateSelection(){
  const v=client?.view();if(!v)return;const enabled=can();
  for(const b of board.querySelectorAll('.qa-cell')){
   const i=Number(b.dataset.cell),t=v.board.typ[i];
   const marked=aim?.kind==='runes'&&aim.cells.includes(i),wind=aim?.kind==='wind'&&selection!==null&&windCells(selection).includes(i);
   b.setAttribute('aria-pressed',String(selection===i||marked||wind));b.classList.toggle('qa-target',!!(marked||wind));
   b.disabled=!enabled||(aim?.kind==='runes'&&(t!==3||!!v.board.runes?.[i]))||(aim?.kind==='wind'&&!windValid(v,i));
  }
  for(const tile of board.querySelectorAll('.tile[data-index]'))tile.classList.toggle('selected',Number(tile.dataset.index)===selection);
  for(const b of bar.querySelectorAll('button[data-spell]'))if(b.dataset.spell!=='lightning')b.classList.toggle('on',aim?.spell===b.dataset.spell);
  const controls=$('qa-tactical-targets');controls.hidden=!tactical(v)||!['runes','wind'].includes(aim?.kind);
  $('qa-rune-confirm').hidden=aim?.kind!=='runes';$('qa-rune-confirm').disabled=!enabled||!aim?.cells?.length;
  for(const id of ['qa-wind-cw','qa-wind-ccw']){$(id).hidden=aim?.kind!=='wind';$(id).disabled=!enabled||selection===null;}
  $('qa-cancel').disabled=!enabled||(!aim&&selection===null);
 }
 function draw(transition=null){
  const v=client?.view(); if(!v)return;
  const mine=v.fighters[v.you], enabled=can();
  board.dataset.revision=String(v.revision);board.dataset.ready=String(enabled);
  board.classList.toggle('enemy-turn',!enabled);
  status.textContent=v.result?(v.result.winner==='draw'?'Ничья':v.result.winner===v.you?'Победа':'Поражение'):!connected?'Нет связи — ввод заблокирован':client.retry()?'Подтверждение команды…':v.turn===v.you?'Ваш ход':'Ход соперника';
  $('moves').textContent=v.revision;
  HMView.buildBoard();
  for(let i=0;i<36;i++){
   const t=v.board.typ[i],val=v.board.val[i],x=i%6,y=Math.floor(i/6);
   if(t!==-1){
    const tile=HMView.createTile({ti:t,type:GEM_TYPES[t],value:val},y,x).el;
    tile.dataset.index=i;tile.classList.toggle('selected',selection===i);
    if(t===null)tile.classList.add('veiled');
    if(transition&&t!==null&&transition.board.typ[i]!==null&&(transition.board.typ[i]!==t||transition.board.val[i]!==val))tile.classList.add('qa-gem-change');
    if(t===null)tile.querySelector('.gem').replaceChildren();
    const rune=v.board.runes?.[i];if(rune){const mark=document.createElement('span');mark.className='qa-rune '+(rune.owner===v.you?'mine':'enemy');mark.setAttribute('aria-label','Руна');mark.title=(rune.owner===v.you?'Ваша руна':'Руна соперника')+' · '+rune.turns+' ход.';tile.append(mark);}

   }
   const b=document.createElement('button');b.type='button';b.className='qa-cell';b.dataset.cell=i;b.style.left=x*100/6+'%';b.style.top=y*100/6+'%';
   b.setAttribute('aria-label','Клетка '+(y+1)+', '+(x+1)+': '+(t===null?'туман':t===-1?'пусто':GEM_NAMES[GEM_TYPES[t]]+' ×'+val));
   const marked=aim?.kind==='runes'&&aim.cells.includes(i),wind=aim?.kind==='wind'&&selection!==null&&windCells(selection).includes(i);
   b.setAttribute('aria-pressed',String(selection===i||marked||wind));b.classList.toggle('qa-target',!!(marked||wind));
   if(v.board.runes?.[i])b.setAttribute('aria-label',b.getAttribute('aria-label')+' · '+(v.board.runes[i].owner===v.you?'ваша руна':'руна соперника'));
   b.disabled=!enabled||(aim?.kind==='runes'&&(t!==3||!!v.board.runes?.[i]))||(aim?.kind==='wind'&&!windValid(v,i));b.onclick=()=>pick(i);board.append(b);
  }
  for(const side of ['left','right']){
   const actual=side==='left'?v.you:other(v.you),f=v.fighters[actual],el=$('fighter-'+side);
   HMView.fighter(side,f,transition?.fighters[actual]);
   el.classList.toggle('active',v.turn===actual&&!v.result);el.classList.toggle('dead',f.hp===0);
   const badge=el.querySelector('.badge');
   badge.replaceChildren();
   for(const effect of [f.vow&&'Клятва '+f.vow.bank+'/'+f.vow.cap,f.ward&&'Щит '+f.ward,f.poison&&'Яд '+f.poison.turns,f.haste&&'Доп. ход',f.magic&&'Молния']){
    if(effect){const chip=document.createElement('span');chip.className='st-chip';chip.textContent=effect;badge.append(chip);}
   }
  }
  HMView.refresh();
  const log=$('log');
  if(log.dataset.match!==v.matchId){
   log.replaceChildren();log.dataset.match=v.matchId;delete log.dataset.revision;
   $('log-wrap').open=!document.body.classList.contains('phone');
   const line=document.createElement('li');
   line.textContent=v.revision?'Бой восстановлен':v.turn===v.you?'Первый ход за вами':'Первый ход за противником';
   log.append(line);
  }
  status.classList.toggle('important',!!v.result||!connected);
  if(v.result)$('qa-lobby-status').textContent=status.textContent;
  if(log.dataset.revision!==String(v.revision)){
   const previous=Number(log.dataset.revision);
   if(transition||Number.isFinite(previous)){
    const line=document.createElement('li');
    const parts=['Ход '+v.revision];
    if(transition){
     for(const k of [v.you,other(v.you)]){
      const n=v.fighters[k].hp-transition.fighters[k].hp;
      if(n)parts.push((k===v.you?'Ваше здоровье':'Здоровье соперника')+': '+(n>0?'+':'')+n+' ХП');
     }
    }else parts.push('Состояние синхронизировано');
    if(v.result)parts.push(status.textContent);
    line.textContent=parts.join(' · ');
    log.prepend(line);
    while(log.children.length>100)log.lastElementChild.remove();
   }
   log.dataset.revision=String(v.revision);
  }
  const facButton=$("qa-faction");bar.replaceChildren(facButton);
  for(const k of ['lightning','fire','square','transmute','heal','chaos','pierce','strike','mirror','tide','sacrifice','temper','fury']){if(!Object.hasOwn(spells,k))continue;const [name,icon]=spells[k],b=document.createElement('button');b.type='button';b.className='magic '+k;b.dataset.kind=k;b.dataset.spell=k;b.title=name;b.setAttribute('aria-label',name);b.disabled=!enabled;if(k==='tide')b.title="Преобразует камни одного цвета в другой, кроме обсидиана. Преобразованные камни участвуют в комбинациях, но не пополняют запас маны. Каскады заклинания не приносят эликсиров и свитков.";const cost=Combat.spellCost({...mine,buffs:[]},k);
   b.title+=' · по '+cost+' камней каждого цвета';
   const equipped=mine.spells?.includes(k);
   if(!equipped){b.title=name+' — не выбрано для боя';b.classList.add('locked');}
   const ready=equipped&&GEM_TYPES.slice(0,3).every(t=>mine.counts[t]>=cost);
   const on=k==='lightning'&&mine.magic;
   b.classList.toggle('on',on);b.classList.toggle('ready',ready&&!on);
   b.disabled=!enabled||!equipped||(!on&&!ready);
   b.innerHTML='<svg class="magic-icon" viewBox="0 0 100 100" aria-hidden="true"><image href="/art/spells/'+k+'.webp" width="100" height="100" preserveAspectRatio="xMidYMid meet"/></svg>';
   b.onclick=()=>{selection=null;if(targets.has(k)){aim={kind:'cast',spell:k};msg('Выберите клетку: '+name);updateSelection();}else{aim=null;send('cast',{spell:k});}};bar.append(b);}
  [...bar.children].slice(0,10).forEach((b,i)=>b.dataset.key=(i+1)%10);
  if(transition){showEffects(v);if(v.result){if(v.result.winner!=='draw')Sound[v.result.winner===v.you?'win':'lose']();}else if(v.effects?.events.some(e=>e.kind==='wave'))Sound.match();else Sound.swap();board.dataset.animatedRevision=String(v.revision);board.dataset.animationCount=String(Number(board.dataset.animationCount||0)+1);}
  const f=$('qa-faction');f.disabled=!enabled;f.textContent=({human:'Боевой стяг',dwarf:'Рунный молот',elf:'Дикий рост',lizard:'Ядовитый укус'})[mine.faction]||'Умение народа';
  f.title='';if(tactical(v)){const entry=tacticalCatalog[mine.faction];f.textContent=tacticalNames[mine.faction]||'Умение народа';if(entry){f.title=entry.name+': '+entry.desc+' Заряд: '+mine.charge+'/15. Ход не тратит.';const icon=document.createElement('img');icon.className='qa-faction-icon';icon.alt='';icon.src='/art/spells/ability-'+entry.id+'.webp';f.prepend(icon);}f.disabled=!enabled||mine.charge<15||mine.factionUsed||(mine.faction==='human'&&!!mine.vow)||(mine.faction==='dwarf'&&v.board.runes.some(x=>x?.owner===v.you));}
  f.setAttribute('aria-label',f.textContent);
  f.style.setProperty('--fc',Factions.get(mine.faction).color);
  f.classList.toggle('ready',mine.charge>=15&&!mine.factionUsed);
  const meter=document.createElement('i');meter.className='charge';
  meter.appendChild(document.createElement('b')).style.width=Math.min(100,Math.round(mine.charge/15*100))+'%';
  f.append(meter);
  updateSelection();requestAnimationFrame(HMView.refresh);
 }
 // Native button clicks handle taps and keyboard activation. Capture only
 // after a real drag has started; do not synthesize clicks on pointerup.
 board.addEventListener('pointerdown',e=>{
  suppressClick=false;drag=null;
  if(!can()||aim||e.button!==0||!e.isPrimary)return;
  const cell=e.target.closest('.qa-cell');if(!cell)return;
  const i=Number(cell.dataset.cell);if(client.view().board.typ[i]===null)return;
  drag={id:e.pointerId,i,x:e.clientX,y:e.clientY,revision:client.view().revision,moved:false};
 });
 board.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId||drag.moved)return;
  if(Math.max(Math.abs(e.clientX-drag.x),Math.abs(e.clientY-drag.y))<board.getBoundingClientRect().width/6*.35)return;
  if(!can()||client.view().revision!==drag.revision){drag=null;return;}
  drag.moved=true;board.setPointerCapture(e.pointerId);
 });
 board.addEventListener('pointercancel',()=>{drag=null;suppressClick=false;});
 board.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId)drag=null;});
 board.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const d=drag;drag=null;
  const dx=e.clientX-d.x,dy=e.clientY-d.y;
  if(!d.moved)return; // the native click selects exactly once
  suppressClick=true;
  if(board.hasPointerCapture(e.pointerId))board.releasePointerCapture(e.pointerId);
  if(!can()||client.view().revision!==d.revision||Math.max(Math.abs(dx),Math.abs(dy))<board.getBoundingClientRect().width/6*.35)return;
  const x=d.i%6+(Math.abs(dx)>Math.abs(dy)?Math.sign(dx):0),y=Math.floor(d.i/6)+(Math.abs(dx)>Math.abs(dy)?0:Math.sign(dy));
  if(x<0||x>=6||y<0||y>=6)return;
  selection=null;send('swap',{a:d.i,b:y*6+x});
 });
 board.addEventListener('click',e=>{if(suppressClick&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();suppressClick=false;}},true);
 function pick(i){
  if(!can())return;const v=client.view();
  if(aim?.kind==='runes'){if(v.board.typ[i]!==3||v.board.runes[i])return;const k=aim.cells.indexOf(i);if(k>=0)aim.cells.splice(k,1);else if(aim.cells.length<2)aim.cells.push(i);msg('Выбрано рун: '+aim.cells.length+'/2. Подтвердите выбор.');updateSelection();return;}
  if(aim?.kind==='wind'){if(!windValid(v,i))return;selection=i;msg('Выберите направление поворота');updateSelection();return;}
  if(aim){const a=aim;aim=null;selection=null;return send(a.kind,a.kind==='cast'?{spell:a.spell,cell:i}:{cell:i});}
  if(selection===i){selection=null;updateSelection();return;}
  if(selection!==null&&Math.abs(Math.floor(selection/6)-Math.floor(i/6))+Math.abs(selection%6-i%6)===1){const a=selection;selection=null;send('swap',{a,b:i});return;}
  // Empty cells are legal swap endpoints in HM. Allow either order.
  selection=v.board.typ[i]===null?null:i;updateSelection();
 }
 function accept(v){
  const out=client.receive(v);if(!out.ok)throw Error(out.reason);
  if(v.revision!==lastRevision){selection=null;aim=null;lastRevision=v.revision;}
  return out;
 }
 async function request(path,command){
  const start=Date.now();const res=await fetch('/qa/'+(lobbyMode?'hm/':'')+path,{signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer '+token,...(command?{'Content-Type':'application/json'}:{})},...(command?{method:'POST',body:JSON.stringify(command)}:{})});
  if(res.headers.has("x-hm-now"))offset=Number(res.headers.get("x-hm-now"))-(start+Date.now())/2;
  if(![200,400,403,409].includes(res.status))throw Error('HTTP '+res.status);
  return res.json();
 }
 function lobbyState(data){
  if(!lobbyMode)return;
  const state=data.state;
  lobby.dataset.state=state||'error';
  $('qa-lobby-status').textContent=({idle:'Выберите способ поиска соперника',queued:'Поиск соперника…',invited:'Приглашение готово',matched:'Соперник найден',finished:'Бой завершён'})[state]||('Ошибка: '+(data.reason||'нет ответа'));
  const link=$('qa-invite-link');link.value=state==='invited'?location.origin+'/qa/lobby#invite='+data.code:'';link.hidden=state!=='invited';
  for(const id of ['qa-queue','qa-invite','qa-accept'])$(id).disabled=!connected||state==='matched'||state==='finished';
  $('qa-leave').disabled=!connected||state==='matched'||state==='idle';
  const rematch=$('qa-rematch');rematch.hidden=state!=='finished'||!data.rematchAvailable;rematch.disabled=!connected||!!data.rematch?.mine;rematch.textContent=data.rematch?.mine?'Ожидаем согласия…':data.rematch?.opponent?'Принять реванш':'Предложить реванш';
  $('qa-history').disabled=!connected||state==='matched';if(state==='matched')$('qa-history-panel').hidden=true;
  lobby.hidden=state==='matched';arena.hidden=!(state==='matched'||state==='finished');
 }
 let lobbyAction=null;
 async function sync(){
  if(running||!token)return;const e=epoch,wasConnected=connected,wasRevision=lastRevision,wasPending=!!client?.retry(),before=client?.view();let transition=null;const action=lobbyAction;running=true;
  try{
   const pending=client?.retry();
   const data=await request(pending?'command':action?action.kind:lobbyMode?'status':'view',pending||action?.payload);
   if(action)lobbyAction=null;
   if(e!==epoch)return;
   if(lobbyMode&&action?.kind==='history'&&!pending){
    if(data.totals&&Array.isArray(data.items)){renderHistory(data);connected=true;}else $('qa-lobby-error').textContent='Не удалось получить историю';return;
   }
   if(lobbyMode&&!pending){
    connected=true;
    if(data.state)lobbyState(data);else if(data.reason){$('qa-lobby-error').textContent='Ошибка: '+data.reason;return;}
    if(!data.view){if(client){client=null;lastRevision=-1;selection=null;aim=null;board.replaceChildren();delete board.dataset.revision;board.dataset.ready='false';delete board.dataset.animationCount;delete board.dataset.animatedRevision;}return;}
   }
   if(lobbyMode&&!pending&&client&&data.view?.matchId!==client.view()?.matchId){
    client=null;lastRevision=-1;selection=null;aim=null;drag=null;delete board.dataset.animationCount;delete board.dataset.animatedRevision;
   }
   if(!client){const v=data.view;client=AuthoritativeLiveQA.create({matchId:v.matchId,ruleId:v.ruleId,you:v.you,newRequestId:()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')});}
   const update=accept(data.view);
   if(pending){if(!client.receipt(data.receipt))throw Error('receipt');msg(data.receipt.ok?'Команда подтверждена':'Команда отклонена: '+data.receipt.reason);}
   connected=true;
   if(lobbyMode&&pending&&data.view?.result)lobbyState({state:'finished'});
   if(wasConnected&&update.animate&&before&&before.matchId===data.view.matchId)transition=before;
  }catch(err){connected=false;
   // An uncertain lobby mutation is reconciled by GET status, never silently repeated.
   // Battle commands have durable request IDs and retain their pending retry.
   if(action){lobbyAction=null;$('qa-lobby-error').textContent='Ответ на запрос потерян. Проверяем состояние; при необходимости повторите действие.';}
   msg('Связь прервана. Повторяем синхронизацию без повторного хода.');if(lobbyMode){$('qa-lobby-status').textContent='Нет связи';for(const id of ['qa-queue','qa-invite','qa-accept','qa-leave','qa-rematch','qa-history'])$(id).disabled=true;}
   if(err.message==='HTTP 401'){sessionStorage.removeItem('hm-seat');$('qa-history-panel').hidden=true;$('qa-history-list').replaceChildren();$('qa-history-totals').textContent='';token='';client=null;lastRevision=-1;selection=null;aim=null;lobbyAction=null;drag=null;board.replaceChildren();delete board.dataset.revision;board.dataset.ready='false';$('qa-connect').hidden=false;$('qa-sync').disabled=true;msg('Неверный или отозванный тестовый ключ.');if(lobbyMode){arena.hidden=true;lobby.hidden=false;$('qa-lobby-status').textContent='Войдите снова';}}}
  finally{if(e===epoch){running=false;if(wasConnected!==connected||wasRevision!==lastRevision||wasPending!==!!client?.retry()){
    if(!transition&&wasConnected===connected&&wasRevision===lastRevision&&client?.retry()&&board.dataset.ready==='false')updateSelection();else draw(transition);
   }}}
 }
 function queueAction(kind,payload={}){if(!lobbyMode||!connected||lobbyAction||client?.retry())return;$('qa-lobby-error').textContent='';lobbyAction={kind,payload};void sync();}
 $('qa-queue').onclick=()=>queueAction('queue');$('qa-invite').onclick=()=>queueAction('invite');$('qa-leave').onclick=()=>queueAction('leave');
 function renderHistory(data){
  const t=data.totals;$('qa-history-totals').textContent='Боёв: '+t.battles+' · Побед: '+t.wins+' · Поражений: '+t.losses+' · Ничьих: '+t.draws;
  const list=$('qa-history-list');list.replaceChildren();
  for(const x of data.items){
   const li=document.createElement('li');li.textContent=({win:'Победа',loss:'Поражение',draw:'Ничья'})[x.result]+' · '+(names[x.opponent.faction]||'Соперник')+' · уровень '+x.opponent.level+' · '+new Date(x.endedAt).toLocaleString('ru-RU');list.append(li);
  }
  if(!data.items.length){const li=document.createElement('li');li.textContent='Завершённых боёв пока нет';list.append(li);}
  $('qa-history-panel').hidden=false;
 }
 $('qa-history').onclick=()=>{if(!connected||lobbyAction||client?.retry())return;lobbyAction={kind:'history'};void sync();};
 $('qa-history-close').onclick=()=>$('qa-history-panel').hidden=true;
 $('qa-rematch').onclick=()=>{const v=client?.view();if(v?.result)queueAction('rematch',{matchId:v.matchId});};
 $('qa-accept').onclick=()=>queueAction('accept',{code:$('qa-invite-code').value.trim()});
 if(lobbyMode){const code=new URLSearchParams(location.hash.slice(1)).get('invite');if(code&&/^[a-f0-9]{32}$/.test(code))$('qa-invite-code').value=code;}
 function send(kind,payload){if(!can())return;const cmd=client.command(kind,payload);if(!cmd)return;msg('Отправка команды…');draw();void sync();}
 $('qa-connect').onsubmit=e=>{e.preventDefault();if(running||client)return;token=$('qa-token').value.trim();if(!token)return;sessionStorage.setItem('hm-seat',token);$('qa-token').value='';$('qa-connect').hidden=true;$('qa-sync').disabled=false;void sync();};
 $('qa-sync').onclick=()=>void sync();
 $('qa-cancel').onclick=()=>{selection=null;aim=null;msg('Выбор отменён');updateSelection();};
 function confirmTarget(payload){if(!can())return;aim=null;selection=null;send('faction',payload);}
 $('qa-rune-confirm').onclick=()=>{if(aim?.kind==='runes'&&aim.cells.length)confirmTarget({cells:[...aim.cells]});};
 for(const [id,dir] of [['qa-wind-cw',1],['qa-wind-ccw',-1]])$(id).onclick=()=>{if(aim?.kind==='wind'&&selection!==null&&windValid(client.view(),selection))confirmTarget({cell:selection,dir});};
 $('qa-faction').onclick=()=>{if(!can())return;selection=null;const v=client.view(),f=v.fighters[v.you];if(tactical(v)&&f.faction==='dwarf'){aim={kind:'runes',cells:[]};msg('Выберите один или два обсидиана');updateSelection();}else if(tactical(v)&&f.faction==='elf'){aim={kind:'wind'};msg('Выберите верхнюю левую клетку участка 2×2');updateSelection();}else if(f.faction==='elf'){aim={kind:'faction'};msg('Выберите клетку для Дикого роста');updateSelection();}else{aim=null;send('faction',{});}};
 window.addEventListener('keydown',e=>{
  if(!can()||e.repeat||e.altKey||e.metaKey||e.ctrlKey||e.target.closest('input,textarea,select'))return;
  if(e.key==='Escape')$('qa-cancel').click();
  if(/^[0-9]$/.test(e.key))bar.querySelector('[data-key="'+e.key+'"]')?.click();
 });
 setInterval(()=>void sync(),500);

 setInterval(()=>{const v=client?.view();HMView.timer(v&&!v.result&&Number.isFinite(v.deadlineMs)?Math.max(0,Math.ceil((v.deadlineMs-Date.now()-offset)/1000)):null);},200);
 let offset=0;
 const key=new URLSearchParams(location.hash.slice(1)).get('seat');
 if(key)history.replaceState(null,'',location.pathname);
 const saved=key||sessionStorage.getItem('hm-seat');
 if(saved){$('qa-token').value=saved;$('qa-connect').requestSubmit();}
 let muted=false;
 $('mute').onclick=()=>{Sound.setMuted(muted=!muted);$('mute').textContent=muted?'Звук выключен':'Звук включён';};
 $('fullscreen').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
})();
