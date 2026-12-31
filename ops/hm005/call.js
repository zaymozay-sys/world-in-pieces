// Shared Arena artwork and local accessibility preferences. No player data in storage.
(function(){
 if(window.HMCall||!document.head?.append)return;
 const add=(parent,tag,text,cls)=>{
  const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;
  parent.append(e);return e;
 };
 const btn=(parent,label,run)=>{
  const b=add(parent,'button',label);b.type='button';b.onclick=run;return b;
 };
 const seals=['','Достойный бой','Спасибо за игру','Прекрасный ход'];
 const gems=['#896343','#476551','#31678b','#763e38','#545790','#854a86','#96344c','#26665e','#57388c','#9c641c'];
 const marks=['✧','◆','⚔','♜','✦','☽','♞','♛','☀','♚','✋','♜','♥','⚔','☘','✦','☽','✧','➤','☮','★','☀','◆','◇','⚔','⌛','☾','×','♛','♥','✦'];
 function jewel(i){
  if(window.HMBanners&&(i<22||i>=28))return window.HMBanners.art(i<10?i:i<22?i+23:i+2);
  const img=document.createElement('img');
  img.alt='';img.className='call-gem';img.width=44;img.height=48;
  const shape=i<10?'M4 9L24 2L44 9V26Q43 41 24 50Q5 41 4 26Z':'M24 3A23 23 0 1 1 23.99 3Z';
  const color=i>=28?'#92291f':gems[i%10];
  img.src='data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 52">
  <defs><linearGradient id="g" x2=".25" y2="1"><stop stop-color="#fff1ac"/><stop offset=".42" stop-color="#a36022"/><stop offset=".72" stop-color="#ffdc79"/><stop offset="1" stop-color="#754120"/></linearGradient><radialGradient id="r" cy=".24"><stop stop-color="${color}"/><stop offset="1" stop-color="#201009"/></radialGradient></defs>
  <path d="${shape}" stroke="url(#g)" stroke-width="3" fill="url(#r)"/>
  <path d="M9 14Q24 3 39 14M12 37Q24 48 36 37" fill="none" stroke="#fbcb71"/>
  <path d="M24 3l4 5-4 4-4-4Z" fill="${color}" stroke="#ffdf99"/>
  <text text-anchor="middle" x="24" y="34" font-family="serif" font-size="22" fill="#ffe69e">${marks[i]}</text></svg>`);
  return img;
 }
 const read=k=>{try{return localStorage.getItem('call-'+k)}catch{return null}};
 const save=(k,v)=>{try{localStorage.setItem('call-'+k,v)}catch{}};
 const css=add(document.head,'style',`
 .call-gem{vertical-align:middle;object-fit:contain;filter:drop-shadow(0 2px 2px #110800)}
 .call-box{color:#ffe2a3;background:radial-gradient(ellipse at top,#53351d,#21130c);border:1px solid #bd8749;border-radius:10px;padding:8px;margin:7px auto;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere}
 .call-box summary,.call-box button,.call-box select{min-height:44px;touch-action:manipulation;cursor:pointer}
 .call-box summary{line-height:1.4;align-content:center}
 .call-box select{display:block;width:100%;font-size:16px;background:#24160d;border:1px solid #bd8749;color:#ffdf94;border-radius:7px}
 .call-box button{max-width:100%;white-space:normal}
 .call-box canvas{width:100%;height:105px}
 #hall-list article{background:repeating-linear-gradient(3deg,#28170966 0 3px,#0002 4px 5px),linear-gradient(110deg,#593a22,#27160c);border:1px solid #aa773d;border-radius:9px;margin:6px 0;padding:8px}
 .call-pair{display:grid;grid-template-columns:1fr 1fr;gap:5px}
 .call-pair>div{background:#1b100b;border:3px double #b47c39;border-radius:12px 12px 24px 24px;text-align:center;min-width:0;padding:6px;overflow-wrap:anywhere}
 .call-pair>div+div{border-color:#ae6753}
 .call-pair img{display:block;margin:auto}
 .call-pair .call-face{width:54px;height:54px;object-fit:contain;border-radius:50%;border:2px solid #d2a054;background:radial-gradient(#76502c,#1d1009)}
 .call-pair .call-gem{width:30px;height:34px;margin-top:-14px;position:relative}
 @media(max-width:440px){
  .call-pair{grid-template-columns:minmax(0,1fr)}
  .call-pair>div{display:grid;grid-template-columns:58px minmax(0,1fr);align-items:center;column-gap:6px}
  .call-pair img.call-face{grid-column:1;grid-row:1/3;align-self:start}
  .call-pair img.call-gem{grid-column:1;grid-row:2;align-self:end;margin:0 auto}
  .call-pair span,.call-pair div div{grid-column:2}
 }

 .call-tip{position:fixed;z-index:2147483600;max-width:min(270px,86vw);max-height:42dvh;overflow:auto;pointer-events:none;font:15px/1.35 system-ui}
 html[data-call-hand=left] .call-box{direction:rtl}
 html[data-call-hand=left] .call-box>*{direction:ltr}
 html[data-call-hand=left] .duel-actions{flex-direction:row-reverse}
 @media(pointer:coarse){
 html[data-call-hand=left] body.hm-arena .tools .bagbar{direction:rtl}
 html[data-call-hand=left] body.hm-arena .tools .bagbar>*{direction:ltr}
 html[data-call-hand=left] #world-profile button.world-close{margin-left:0;margin-right:auto}
 html[data-call-hand=left] body.hm-arena #dock-menu{order:-1}
 }
 @media(prefers-reduced-motion:no-preference){.call-emote{animation:call-wave .65s ease-in-out 2 alternate}@keyframes call-wave{to{transform:rotate(9deg) scale(1.09)}}}
 `);
 function apply(){
  const root=document.documentElement;
  root.dataset.callHand=read('hand')==='left'?'left':'right';
  root.style.setProperty('--call-size',({small:'14px',large:'18px'})[read('size')]||'16px');
 }
 apply();
 css.textContent+=`.meet-signs{display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:6px;margin:6px 0}
html body .meet-signs button,#world-profile .meet-signs button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;width:100%;margin:0;min-width:0;padding:6px 2px;white-space:normal;overflow-wrap:anywhere;font-size:14px;touch-action:manipulation}
.meet-signs button span:first-child{width:44px;height:44px;border-radius:50%;background:url('/online/hall/meet-signs.webp') 0 0/200% 200%}
@media(prefers-reduced-motion:no-preference){
 body:not(.meet-eco) .meet-signs button:active span:first-child{transform:scale(.87)}
 body:not(.meet-eco) .meet-signs button span:first-child{transition:transform .16s ease}
}
`;
 css.textContent+='html body :is(.call-box,#world-profile,#contacts,#hall-list,#results,#film-host),html body main:not(.game) :is(summary,button){font-size:var(--call-size)}';
 function settings(host){
  const box=add(host,'details',null,'call-box');add(box,'summary','Управление и уведомления');
  for(const [key,title,values] of [['hand','Ведущая рука',{right:'Правая',left:'Левая'}],['size','Текст Арены',{normal:'Обычный',small:'Компактный',large:'Крупный'}],['notify','Друзья на карте',{on:'Сообщать о входе',off:'Без уведомлений'}],['energy','Карта',{normal:'Плавное движение',eco:'Экономить заряд'}]]){
   const label=add(box,'label',title),sel=add(label,'select');
   for(const [v,t] of Object.entries(values))add(sel,'option',t).value=v;
   sel.value=read(key)||Object.keys(values)[0];sel.onchange=()=>{save(key,sel.value);apply();if(key==='energy')window.dispatchEvent(new Event('hm-energy'))};
  }
 }
 function career(host,api){
  const box=add(host,'details',null,'call-box');add(box,'summary','Моя Арена · рейтинг и соперники');
  const content=add(box,'div');let seq=0;
  box.ontoggle=async()=>{
   const id=++seq;if(!box.open)return;
   content.textContent='Открываем архив…';
   try{
    const [data,h]=await Promise.all([api.social('career'),api.history()]);
    if(seq!==id)return;
    content.replaceChildren();
    const {wins,losses,draws}=h.totals,total=wins+losses+draws;
    add(content,'p',total?'В архиве · '+total+' боёв · побед '+wins+' ('+Math.round(100*wins/total)+'%) · поражений '+losses+' · ничьих '+draws:'Пока нет боёв');
    const spells={"lightning": "Шаровая молния", "fire": "Огненный крест", "square": "Захват", "transmute": "Превращение", "heal": "Целебный дождь", "chaos": "Хаос", "pierce": "Выпад", "strike": "Удар", "mirror": "Зеркало", "tide": "Прилив", "sacrifice": "Жертва", "temper": "Закалка", "fury": "Кулак ярости", "fang": "Клык", "lick": "Зализать раны", "claw": "Коготь"};
    const magic=new Map();
    for(const m of h.items)for(const [key,n] of Object.entries(m.stats?.magic||{}))magic.set(key,(magic.get(key)||0)+n);
    if(magic.size)add(content,'p','Частая магия · '+[...magic].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k,n])=>(spells[k]||k)+' ×'+n).join(', '));
    if(data.curve.length){
     const text=add(content,'p'),chart=add(content,'canvas');chart.width=620;chart.height=210;
     const draw=n=>{
      const v=data.curve.slice(0,n).reverse(),min=Math.min(...v),max=Math.max(...v);
      text.textContent='Рейтинг за '+v.length+' боёв · '+v[0]+' → '+v.at(-1)+' · пик '+max;
      const c=chart.getContext('2d');c.clearRect(0,0,620,210);c.strokeStyle='#f8cf71';c.lineWidth=5;c.beginPath();
      v.forEach((y,i)=>c.lineTo(9+602*i/Math.max(1,v.length-1),max===min?105:195-180*(y-min)/(max-min)));c.stroke();
      c.fillStyle='#ffedbb';c.fillRect(v.length===1?5:607,max===min?101:191-180*(v.at(-1)-min)/(max-min),9,9);
     };
     for(const n of [10,30,100])btn(content,n,()=>draw(n));draw(10);
    }
    add(content,'h3','Постоянные соперники');
    for(const r of data.rivals){
     const group=add(content,'details',null,'call-box');
     add(group,'summary',(r.name||'Герой')+' · история встреч');
     const log=add(group,'div');
     group.ontoggle=async()=>{
      if(!group.open)return;
      log.textContent='Загрузка…';
      try{
       const {items}=await api.social('rival',r.number);log.replaceChildren();
       for(const m of items)btn(log,new Date(m.ended).toLocaleDateString('ru-RU')+' · '+({win:'Победа',draw:'Ничья',loss:'Поражение'})[m.outcome]+' · № '+Number(m.number),()=>window.HMBanners.replay(m.number));
      }catch{log.textContent='Архив недоступен'}
     };
     const b=btn(content,'',async()=>{
      b.disabled=true;
      try{await api.social(r.star?'unstar':'star',r.number);r.star=!r.star;label()}
      catch{b.textContent='Не удалось сохранить'}finally{b.disabled=false}
     });
     const label=()=>{b.textContent=(r.star?'★ ':'☆ ')+(r.name||'Соперник')+' · боёв '+r.games;b.setAttribute('aria-pressed',String(r.star))};label();
    }
    for(const t of data.thanks)add(content,'p',seals[t.seal]+' · № '+Number(t.number)).prepend(jewel(27+t.seal));
   }catch{if(id===seq)content.textContent='Не удалось открыть архив. Откройте раздел ещё раз.'}
  };
 }
 function gratitude(row,number,api){
  const group=add(row,'details',null,'call-box');add(group,'summary','Поблагодарить');
  let busy=false;
  for(let i=1;i<=3;i++){
   const b=btn(group,seals[i],async()=>{
    if(busy)return;busy=true;
    try{await api.social('salute',number+':'+i);group.replaceWith('Печать отправлена')}
    catch(e){if(e.message==='already-sent')group.replaceWith('Вы уже поблагодарили соперника');else{busy=false;b.textContent='Повторить отправку'}}
   });b.prepend(jewel(27+i));
  }
 }
 // Preview without committing a spell. Suppress only the click from this gesture.
 let press,tip,block,hide;
 const clear=()=>{clearTimeout(press?.timer);press=null};
 const close=()=>{tip?.remove();tip=null;clearTimeout(hide)};
 function preview(b){
  close();
  const text=b.title||b.getAttribute('aria-label')||b.querySelector('img')?.alt||b.textContent;
  if(!text)return;
  tip=add(document.body,'aside',text,'call-box call-tip');
  tip.setAttribute('role','status');
  const v=window.visualViewport,r=b.getBoundingClientRect(),top=v?.offsetTop||0,left=v?.offsetLeft||0;
  const h=v?.height||innerHeight,w=v?.width||innerWidth;
  const x=Math.max(left+6,Math.min(left+w-tip.offsetWidth-6,r.left+(r.width-tip.offsetWidth)/2));
  const y=r.top-top>=tip.offsetHeight+14?r.top-tip.offsetHeight-14:r.bottom+5;
  tip.style.left=x+'px';tip.style.top=Math.max(top+4,Math.min(top+h-tip.offsetHeight-14,y))+'px';
  hide=setTimeout(close,4000);
 }
 window.addEventListener('pointerdown',e=>{
  clear();close();block=null;
  const b=e.target.closest?.('#spellbar button,#bagbar button,#dock-menu, #arena-return,#arena-rematch,.call-box button');
  if(!b||e.pointerType==='mouse')return;
  press={b,x:e.clientX,y:e.clientY,id:e.pointerId};
  if(b.closest('#spellbar,#bagbar'))press.timer=setTimeout(()=>{block=b;preview(b)},450);
 },true);
 window.addEventListener('pointermove',e=>{
  if(press?.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10){
   block=press.b;clear();close();
  }
 },true);
 window.addEventListener('pointerup',clear,true);
 window.addEventListener('pointercancel',()=>{clear();close()},true);
 window.addEventListener('click',e=>{
  if(block?.contains(e.target)&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();block=null}
 },true);
 window.visualViewport?.addEventListener('resize',()=>{clear();close()});
 window.HMCall={blocked:e=>e.detail!==0&&block?.contains(e.target),add,btn,jewel,read,settings,career,gratitude};
})();
