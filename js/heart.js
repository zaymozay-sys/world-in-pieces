// Local preview only. No campaign writes or economy operations.
const HeartWorld=(()=>{
 const day=d=>Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000);
 const week=n=>Math.floor((n+3)/7);
 const cache=new Map();
 function advance(s,n,w){
  if(!s||!Array.isArray(s.days))s={days:[],goal:10,start:w,badges:[]};
  if(s.last!==n){
   if(week(s.last)!==week(n))s.weekStart=w;
   s.last=n;s.daily=w;s.peace=false;
   if(!s.days.includes(n))s.days.push(n);
  }
  const goals=tasks(s,w);
  goals.forEach(([name,value,target,token])=>{
   if(value>=target&&!s.badges.includes(token))s.badges.push(token);
  });
  return s;
 }
 function tasks(s,w){
  const visits=s.days.filter(x=>week(x)===week(s.last)).length;
  return [['Сегодня · победы',w-s.daily,1+s.last%3,'Клинок'],
   ['Сегодня · осмотр места или занятие питомца',Number(!!s.peace),1,'Следопыт'],
   ['За неделю · победы',w-s.weekStart,12,'Щит'],
   ['За неделю · дни на карте',visits,3,'Компас'],
   ['Личная цель · победы',w-s.start,s.goal,'Звезда'],
   ['Всего дней на карте',s.days.length,7,'Маяк']];
 }
 function save(k,s){
  cache.set(k,s);
  try{localStorage.setItem(k,JSON.stringify(s))}catch{}
 }
 function visit(p){
  if(!p?.faction)return;
  const k='hm-heart-v1:'+JSON.stringify([p.name,p.faction,p.gender]);
  const n=day(new Date()),w=p.wins||0;
  let s=cache.get(k);
  const peace=!!p.daily?.peaceful&&typeof Daily!=='undefined'&&p.daily.date===Daily.today();
  if(s?.last===n&&s.w===w&&(!peace||s.peace))return {s,k};
  if(!s)try{s=JSON.parse(localStorage.getItem(k))}catch{}
  if(!Array.isArray(s?.badges))s=null;
  s=advance(s,n,w);s.w=w;
  if(peace){s.peace=true;advance(s,n,w)}save(k,s);return {s,k};
 }
 function open(p){
  if(!p?.faction||document.getElementById('hm-heart'))return;
  const {s,k}=visit(p),w=p.wins||0;
  const el=(tag,t)=>{const e=document.createElement(tag);if(t)e.textContent=t;return e};
  const d=el('dialog');d.id='hm-heart';d.setAttribute('aria-label','Сердце мира');
  const style=el('style',`
   #hm-heart{box-sizing:border-box;width:min(94vw,480px);max-height:90dvh;overflow:auto;overscroll-behavior:contain;background:linear-gradient(135deg,#382536,#181523 65%);color:#ffe5ae;border:2px solid #bf9453;border-radius:18px;padding:14px;font:16px/1.45 Georgia,serif;text-align:center}
   #hm-heart::backdrop{background:#080510bc}
   #hm-heart :is(button,select){font:inherit;color:#ffdf9c;background:#382633;border:1px solid #bc914a;border-radius:10px;min-height:44px;max-width:100%;padding:6px 10px;margin:2px}
   #hm-heart header{display:flex;justify-content:space-between;align-items:center;font-size:22px}
   #hm-heart progress{width:100%;accent-color:#d7a452}
   #hm-heart .stage{position:relative;margin:12px auto;width:min(100%,290px);aspect-ratio:1;background:radial-gradient(#8f6355,#211a30 72%);border-radius:22px;overflow:hidden;box-sizing:border-box}
   #hm-heart .stage img{position:absolute;object-fit:contain;height:100%;width:100%;inset:0}
   #hm-heart .stage img:first-child{width:32%;height:32%;left:4%;top:5%}
   #hm-heart .stage img:last-child{width:36%;height:36%;left:62%;top:61%}
   @media(prefers-reduced-motion:no-preference){#hm-heart .flare{animation:hmFlare 1s ease-out}}
   @keyframes hmFlare{50%{filter:brightness(1.55);box-shadow:0 0 22px #ffcd67}}
  `);
  const body=el('section'),head=el('header','Сердце мира');
  function button(t,fn){const b=el('button',t);b.onclick=fn;return b}
  const close=button('',()=>d.close());close.setAttribute('aria-label','Закрыть');
  const art=location.pathname.startsWith('/online/')?'/art/':'art/';
  close.style.cssText='width:44px;border:0;background:center/contain no-repeat url('+art+'ui/btn-close.webp)';
  head.append(close);
  function show(){
   body.replaceChildren(el('p','Отметки и знаки хранятся в этом браузере. Пропуск дня не стирает коллекцию.'));
   for(const [title,value,target] of tasks(s,w)){
    const bar=el('progress');bar.max=target;bar.value=Math.max(0,value);
    body.append(el('div',title+' · '+Math.max(0,value)+' / '+target),bar);
   }
   for(const goal of [5,10,25])body.append(button('Цель '+goal,()=>{s.goal=goal;advance(s,s.last,w);save(k,s);show()}));
   body.append(el('h3','Последние 14 дней'),el('div',Array.from({length:14},(_,i)=>{
    const n=s.last-13+i;return new Date(n*86400000).getUTCDate()+(s.days.includes(n)?' ✦':' ·');
   }).join('  ')),el('h3','Коллекция'),el('div',s.badges.join(' · ')||'Первый знак откроется за победы'));
  }
  function preview(){
   const stage=el('div');stage.className='stage';
   const imgs=['Дом','Герой','Спутник'].map(t=>{const i=el('img');i.alt=t;stage.append(i);return i});
   body.replaceChildren(stage);
   function choose(label,items,fn){
    const sel=el('select');sel.setAttribute('aria-label',label);
    items.forEach(([name,key])=>sel.add(new Option(name,key)));
    sel.onchange=()=>fn(sel.value);sel.onchange();body.append(sel);
   }
   const hero=['elf','dwarf','lizard','human'].includes(p.faction)?p.faction:'human';
   choose('Образ',[['Странник',1],['Хранитель',2],['Чемпион',3]],v=>imgs[1].src=art+'heroes/'+hero+'-'+(p.gender==='f'?'f':'m')+'-body-'+v+'.webp');
   choose('Спутник',[['Лис','fox'],['Дракон','dragon'],['Кот','cat']],v=>imgs[2].src=art+'pets/'+v+'.webp');
   choose('Дом',[['Фонарь','door-lantern'],['Карта','wall-map'],['Глобус','shelf-globe']],v=>imgs[0].src=art+'decor/'+v+'.webp');
   choose('Рамка профиля',[['Янтарь','#e9ba67'],['Лёд','#aedffc'],['Аметист','#cfa2ed']],v=>stage.style.border='5px double '+v);
   body.append(button('Сияние победы',()=>{stage.classList.remove('flare');void stage.offsetWidth;stage.classList.add('flare')}),
    el('p','Только примерка. Облик, спутник и декор не меняют персонажа.'));
  }
  d.append(style,head,button('Испытания',show),button('Примерочная',preview),body);
  d.onclose=()=>d.remove();document.body.append(d);show();d.showModal();
 }
 return {open,visit,advance,day,tasks};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=HeartWorld;
