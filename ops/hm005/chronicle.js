/* Shared read-only renderer for the Arena and the authenticated analytics panel. */
(function(){
'use strict';
const spells={lightning:'Шаровая молния',fire:'Огненный крест',square:'Захват',transmute:'Превращение',heal:'Целебный дождь',chaos:'Хаос',pierce:'Выпад',strike:'Удар',mirror:'Зеркало',tide:'Прилив',sacrifice:'Жертва',temper:'Закалка',fury:'Кулак ярости',fang:'Клык',lick:'Зализать раны',claw:'Коготь'};
const items={scroll:'Свиток спешки',scrollvenom:'Свиток отравы',scrollregen:'Свиток регенерации',power:'Эликсир силы',defense:'Эликсир брони',health:'Эликсир жизни',stones:'Эликсир камней',venom:'Эликсир отравы',block:'Эликсир блока',leech:'Эликсир регенерации',ricochet:'Эликсир рикошета',fury:'Эликсир ярости',cunning:'Эликсир хитрости',swap:'Эликсир превращения',road:'Тоник дороги',speed:'Тоник скорости',wit:'Тоник хитрости',food:'Вкусный корм',endure:'Стойкость'};
function add(parent,tag,text,cls){
 const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;
 parent.append(n);return n;
}
function button(parent,text,fn){
 const b=add(parent,'button',text);b.type='button';b.onclick=fn;return b;
}
const coords=i=>'ABCDEF'[i%6]+(1+Math.floor(i/6));
const targets=a=>[a.a,a.b,a.cell,...(a.cells||[])].filter(Number.isInteger);
function action(a){
 const label=({swap:'Обмен',cast:spells[a.spell]||a.spell,item:String(a.key||'').split(':').map((k,i)=>i?'ур. '+k:items[k]||k).join(' '),faction:'Способность фракции',timeout:'Пропуск хода'})[a.kind];
 return [label||a.kind,...targets(a).map(coords),a.dir].filter(Boolean).join(' ');
}
function player(host,data){
 const frames=data.steps||[];
 host.replaceChildren();
 if(!frames.length){host.textContent='Журнал не сохранился.';return}
 const root=add(host,'section',null,'hm-film');
 const styles=add(root,'style');
 styles.textContent=`
 .hm-film{max-width:480px;box-sizing:border-box;margin:12px auto;padding:12px;background:#211711;color:#ffe6ac;border:1px solid #aa8448;border-radius:12px;overflow-wrap:anywhere;font:15px/1.45 system-ui}
 .hm-film .duel,.hm-film .controls{display:flex;align-items:center;gap:6px;justify-content:center;text-align:center}
 .hm-film .duel>*{flex:1;min-width:0}
 .hm-film .tiles{display:grid;grid-template-columns:repeat(6,1fr);gap:3px;max-width:min(340px,54dvh);margin:10px auto}
 .hm-film .tiles span{display:grid;place-items:center;aspect-ratio:1;border-radius:16%;background:#35271c center/contain no-repeat;text-shadow:0 1px 4px black,1px 1px 2px black;font:bold 18px Georgia;color:white}
 .hm-film .tiles .target{box-shadow:inset 0 0 0 2px #ffcf53}
 .hm-film .controls{flex-wrap:wrap}
 .hm-film button,.hm-film select{font:600 14px system-ui;width:auto;margin:0;min-height:44px;min-width:44px;padding:6px;border-radius:6px;color:#2d1b0a;background:#edc478}
 .hm-film input{width:100%;padding:0;margin:0;min-height:36px;accent-color:#ebb451}
 .hm-film .event{text-align:center;min-height:44px;color:#fff0ca}
 .hm-film details{margin-top:10px}.hm-film summary{cursor:pointer}`;
 let pos=0,playing=false,timer;
 const initial=frames[0].detail,legacy=!initial.board||frames[0].rev!==0;
 const names={left:initial.fighters?.left.name||data.first||'Слева',right:initial.fighters?.right.name||data.second||'Справа'};
 if(legacy)add(root,'p','Архивный журнал · начальная доска не записана.');
 const header=add(root,'div',null,'duel'),left=add(header,'div'),right=add(header,'div');
 const board=add(root,'div',null,'tiles'),event=add(root,'div',null,'event');
 const range=add(root,'input');range.type='range';range.min=0;range.setAttribute('aria-label','Шаг боя');
 const controls=add(root,'div',null,'controls');
 const prev=button(controls,'◀',()=>seek(pos-1)),play=button(controls,'Пуск',toggle),next=button(controls,'▶',()=>seek(pos+1));
 prev.setAttribute('aria-label','Предыдущий шаг');next.setAttribute('aria-label','Следующий шаг');
 button(controls,'−5',()=>seek(pos-5));
 button(controls,'+5',()=>seek(pos+5));
 button(controls,'К последнему шагу',()=>seek(frames.length-1));
 const speed=add(controls,'select');speed.setAttribute('aria-label','Скорость');
 for(const k of [1,2,4])add(speed,'option','×'+k).value=k;
 const info=add(root,'details');add(info,'summary','Статистика и журнал');
 const stats=add(info,'div');
 function totals(){
  stats.replaceChildren();
  const elapsed=Math.max(0,Math.round((Date.parse(frames.at(-1).at)-Date.parse(frames[0].at))/1000));
  if(Number.isFinite(elapsed))add(stats,'p','По журналу: '+elapsed+' с');
  for(const side of ['left','right']){
   const counts={};let lost=0,healed=0;
   frames.forEach(({detail:d},i)=>{
    if(i){const delta=d[side]-frames[i-1].detail[side];lost+=Math.max(-delta,0);healed+=Math.max(delta,0)}
    if(d.side===side){const k=d.action.kind;counts[k]=(counts[k]||0)+1}
   });
   add(stats,'p',names[side]+' · Обмены '+(counts.swap||0)+' · Магия '+(counts.cast||0)+' · Способности '+(counts.faction||0)+' · Предметы '+(counts.item||0)+' · Пропуски '+(counts.timeout||0)+' · Снижение / прирост здоровья по шагам '+lost+' / '+healed);
  }
  for(const f of frames)if(f.rev)add(stats,'div',f.rev+'. '+names[f.detail.side]+' · '+action(f.detail.action));
 }
 function render(){
  const f=frames[pos],d=f.detail;
  for(const [side,box] of [['left',left],['right',right]]){
   const hero=d.fighters?.[side];
   box.replaceChildren();add(box,'strong',names[side]);
   add(box,'div','♥ '+d[side]+(hero?' / '+hero.max:'')+(hero?.charge!=null?' · ⚡ '+hero.charge:''));
  }
  board.replaceChildren();
  const mark=targets(d.action);
  d.board?.typ.forEach((t,i)=>{
   const v=d.board.val[i],r=d.board.runes?.[i];
   const tile=add(board,'span',(v||'')+(r?'✦':''),mark.includes(i)?'target':'');
   const gem=['sapphire','ruby','emerald','onyx'][t];
   if(gem)tile.style.backgroundImage='url("/art/gems/'+gem+'.webp")';
   tile.title=coords(i)+(r?' · Руна':'');
  });
  const result=d.result||(!data.live&&pos===frames.length-1&&data.winner?data:null);
  event.textContent=(f.rev?'Шаг '+f.rev+' · '+names[d.side]+' · '+action(d.action):'Начало боя')+
   (result?' · '+(names[result.winner]?'Победа: '+names[result.winner]:'Ничья')+' · '+({hp:'здоровье','timeout-limit':'пропуски','invalid-limit':'ошибки'})[result.reason]:(d.turn?' · Ход: '+names[d.turn]:''));
  prev.disabled=pos===0;next.disabled=pos===frames.length-1;
  range.max=frames.length-1;range.value=pos;
  play.textContent=playing?'Пауза':'Пуск';
 }
 function seek(i){clearTimeout(timer);playing=false;pos=Math.max(0,Math.min(i,frames.length-1));render()}
 range.oninput=()=>seek(Number(range.value));
 function tick(){
  if(!root.isConnected)return;
  if(pos<frames.length-1)pos++;
  if(pos===frames.length-1&&(!data.live||frames[pos].detail.result))playing=false;
  render();if(playing)timer=setTimeout(tick,1600/Number(speed.value));
 }
 function toggle(){
  if(playing)return seek(pos);
  if(pos===frames.length-1&&!data.live)pos=0;
  playing=true;render();timer=setTimeout(tick,1600/Number(speed.value));
 }
 totals();render();
 if(data.live)toggle();
 return {append(rows){frames.push(...rows);if(frames.at(-1).detail.result)data.live=false;totals();render()},stop(){clearTimeout(timer)}};
}
window.HMChronicle={player,add,button};
})();
