// Atlas order: 10 leagues, 4 standards, 16 devices, 3 seals, 12 emotions,
// 5 frames, 6 medals. The identity of a player is never encoded in the artwork.
(()=>{
 if(!window.HMCall||window.HMBanners)return;
 const {add,btn}=window.HMCall,el=id=>document.getElementById(id);
 function art(i,size=44){
  const icon=document.createElement('i');
  icon.setAttribute('aria-hidden','true');
  icon.className='hm-illustration';
  icon.style.cssText='width:'+size+'px;height:'+size+'px;background-position:'+((i%8)*100/7)+'% '+(Math.floor(i/8)*100/6)+'%';
  return icon;
 }
 function flag(style){
  const node=document.createElement('span');node.className='personal-flag';
  node.style.setProperty('--silk',['#782722','#10454a','#493469','#855214','#184876','#45301c'][Math.floor(style/64)%6]);
  node.append(art(10+style%4,66),art(14+Math.floor(style/4)%16,34));return node;
 }
 function face(person,frame=0){
  const node=document.createElement('span');node.className='framed-face';
  const img=add(node,'img');img.alt='';
  const race=['human','elf','dwarf','lizard'].includes(person?.faction)?person.faction:'human';
  img.src='/art/map/hero-'+race+'-'+(person?.gender==='f'?'f':'m')+'.webp';
  node.append(art(45+frame,76));return node;
 }
 function configure(host,profile,card,api){
  const section=add(host,'details',null,'call-box');
  add(section,'summary','Знамя и рамка');
  let style=card.style;
  const preview=add(section,'div',null,'standard-preview');
  const update=()=>preview.replaceChildren(face(profile,Math.floor(style/384)),flag(style));
  update();
  for(const [label,count,factor,labels] of [
   ['Полотнище',4,1,['Люди','Эльфы','Гномы','Ящеры']],
   ['Знак',16,4,['Роза','Месяц','Звезда','Орёл','Волк','Секира','Наковальня','Древо','Перо','Медведь','Олень','Корабль','Змей','Горы','Молния','Часы']],
   ['Цвет',6,64,['Багряный','Изумрудный','Лиловый','Янтарный','Синий','Коричневый']],
   ['Рамка',5,384,['Бронза','Серебро','Золото','Изумруд','Рубин']]]){
    const sel=add(add(section,'label',label),'select');
    labels.forEach((s,i)=>add(sel,'option',s).value=i);
    sel.selectedIndex=Math.floor(style/factor)%count;
    sel.onchange=()=>{style+=(sel.selectedIndex-Math.floor(style/factor)%count)*factor;update();save.textContent='Сохранить'};
  }
  const save=btn(section,'Сохранить',async()=>{
   const sent=style;save.disabled=true;
   try{await api.social('banner',sent);card.style=sent;save.textContent=sent===style?'Сохранено':'Сохранить';host.querySelector('.standard-preview')?.replaceChildren(face(profile,Math.floor(sent/384)),flag(sent))}
   catch{save.textContent='Повторить сохранение'}finally{save.disabled=false}
  });
 }
 let active='duel',profile,personal,book,api,openReplay;
 const tabs={duel:'Поединок',leaders:'Герои',chronicle:'Трибуны',past:'Летопись',friends:'Братство',fighter:'Мой боец'};
 const main=document.querySelector('main');
 const sheet=add(document.head,'style',`
 .hm-illustration{display:inline-block;vertical-align:middle;flex:none;background:url('/online/hall/heraldry.webp') no-repeat;background-size:800% 700%}
 .framed-face,.personal-flag{position:relative;display:inline-grid;place-items:center;vertical-align:middle}
 .framed-face>*{grid-area:1/1}.framed-face img{width:57px;height:57px;object-fit:cover;border-radius:50%;background:#372214}
 .framed-face i{z-index:1}.personal-flag{border:1px solid #a77c41;border-radius:5px 5px 24px 24px;background:var(--silk);padding:2px}
 .personal-flag i:last-child{margin-top:-8px}
 .standard-preview{display:flex;align-items:center;justify-content:space-evenly;gap:8px;flex-wrap:wrap}
 .arena-nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin:6px 0}
 .arena-nav button{margin:0;width:100%;padding:4px;line-height:1.12;min-height:44px;white-space:normal;overflow-wrap:anywhere}
 .arena-nav [aria-pressed=true]{background:linear-gradient(#ffedb7,#c78a36);color:#321c08;border-color:#ffd179}
 .arena-scenery{position:relative;isolation:isolate;overflow:hidden;border:1px solid #b88442;border-radius:9px;min-height:80px;display:flex;align-items:end;padding:9px;text-shadow:0 2px 3px black;color:#ffe0a3;font:700 21px Georgia}
 .arena-scenery:before,.arena-scenery:after{content:"";position:absolute;inset:0;z-index:-1}
 .arena-scenery:before{background:url('/online/hall/stands.webp') var(--scene,0 0)/200% 200%}
 .arena-scenery:after{background:linear-gradient(transparent,#140a01ce)}
 .page-out{display:none!important}
 main[data-arena] :is(#friends,#leaders,#past,#chronicle)>summary{display:none}
 main[data-arena] #actions:not([hidden]){display:flex;flex-direction:column;gap:7px}
 main[data-arena] #actions>#queue{order:6;position:sticky;bottom:max(5px,env(safe-area-inset-bottom));z-index:3;min-height:48px}
 main[data-arena] #actions>*{max-width:100%;box-sizing:border-box;width:100%}
 main[data-arena] #contacts .sealed{border:3px double #be9055;background:linear-gradient(130deg,#513520,#231409);padding:10px;border-radius:9px}
 #dispatches button,#dispatches p{display:block;width:100%;margin:5px 0}
 #call-hub,#fighter-sheet{min-width:0;overflow-wrap:anywhere}
 #fighter-sheet .medals{display:flex;justify-content:center;flex-wrap:wrap}
 .hm-economy :is(.world-traveller,.call-emote,#arena-notice,.arena-scenery,.promotion){animation:none!important;transition:none!important}
 @media(orientation:landscape) and (max-height:510px) and (min-width:520px){
 main[data-arena]{position:relative;width:100%;max-width:940px;padding-left:calc(151px + env(safe-area-inset-left))!important}
 .arena-nav{position:fixed;left:max(5px,env(safe-area-inset-left));top:3px;bottom:4px;grid-template-columns:1fr;overflow:auto;width:136px;z-index:4;background:#211308;margin:0}
 .arena-scenery{min-height:48px}
 }
 `);
 add(document.head,'style',`
 main[data-arena] .arena-nav button{border-image:none;border:1px solid #997444;border-radius:8px;font-size:clamp(14px,4vw,17px)!important;line-height:1.15;font-family:Georgia,serif;min-width:0;white-space:normal}
 main[data-arena] .arena-nav [aria-pressed=true]{text-shadow:0 1px #ffdfab;border-color:#ffe19e}
 main[data-arena]:not([data-arena=duel]) :is(#overview+p,#availability,#hero-summary,#linkbox,#leave,#rematch,#ready-panel,#resume,label:has(#arena-vibrate)){display:none!important}
 main[data-arena]:not([data-arena=duel]) #status:not([data-error]){display:none}
 main[data-arena] #overview+p{font-size:14px}
 body>main~#queue{display:none}
 body:has(main[data-arena=duel] #actions:not([hidden])){display:flex;flex-direction:column;height:100dvh;min-height:0;box-sizing:border-box}
 body:has(main[data-arena=duel] #actions:not([hidden])) main{overflow-y:auto;overscroll-behavior:contain;flex:1 1 auto;width:100%;min-height:0;margin:0 auto}
 body:has(main[data-arena=duel] #actions:not([hidden]))>#queue{display:block;flex:none;margin:4px auto 0;width:min(98%,36rem);max-width:100%}
 @media(orientation:landscape) and (max-height:510px) and (min-width:520px){
 body:has(main[data-arena=duel] #actions:not([hidden]))>#queue{width:calc(100% - 154px);margin-left:150px}
 }
 @media(max-width:360px){.arena-nav{grid-template-columns:repeat(2,minmax(0,1fr))}.arena-scenery{min-height:58px}}
 .hm-economy :is(#l-amb,.map-clouds,.map-wx i,.mon .bob,.siege-ring){animation-play-state:paused!important}
 .hm-economy :is(#l-amb,.map-clouds,.map-wx i){display:none!important}
 `);
 const eco=()=>{try{return localStorage.getItem('hm-economy')==='1'}catch{return false}};
 document.documentElement.classList.toggle('hm-economy',eco());
 function ornament(host,slot,size){
  const art=document.createElement('span');
  art.setAttribute('aria-hidden','true');
  art.style.cssText='display:inline-block;vertical-align:middle;flex:none;border-radius:50%;width:'+size+'px;height:'+size+'px;margin-right:4px;background:url(/online/crossroads350.svg) '+(slot%10*100/9)+'% '+(Math.floor(slot/10)*100/7)+'% / 1000% 800% no-repeat';
  if(slot>=50&&slot<=57){
   const tile=[0,12,7,11,6,8,13,14][slot-50];
   art.style.borderRadius='0';
   art.style.background="url('/online/relics350.webp') "+(tile%4*100/3)+'% '+(Math.floor(tile/4)*100/3)+'% / 400% 400% no-repeat';
  }
  host.prepend(art);
 }
 function switchPage(key,push=true){
  if(!tabs[key]||!book)return;
  active=key;main.dataset.arena=key;main.scrollTop=0;
  for(const b of book.children)b.setAttribute('aria-pressed',String(b.dataset.tab===key));
  for(const [tab,ids] of Object.entries({duel:['actions','overview','hero-summary','forecast'],leaders:['leaders'],friends:['friends'],chronicle:['chronicle','best-day'],past:['past'],fighter:['call-hub','fighter-sheet']})){
   for(const id of ids){
    const e=el(id);if(!e)continue;
    e.classList.toggle('page-out',key!==tab);
    if(e.tagName==='DETAILS')e.open=key===tab;
   }
  }
  const scene=el('arena-scene');scene.textContent=tabs[key];
  const tabIndex=Object.keys(tabs).indexOf(key);
  ornament(scene,74+tabIndex,38);

  scene.style.setProperty('--scene',({chronicle:'100% 0',leaders:'0 100%',fighter:'0 100%',past:'100% 100%',friends:'100% 100%'})[key]||'0 0');
  if(push)history.pushState({tab:key},'',location.pathname+location.search);
  if(el('dispatches'))el('dispatches').open=false;
  window.scrollTo(0,0);
 }
 async function notices(){
  const feed=el('dispatch-content');if(!feed)return;
  feed.textContent='Проверяем…';
  try{
   const [social,career,overview]=await Promise.all(['list','career','overview'].map(k=>api.social(k)));
   feed.replaceChildren();
   for(const f of social.friends||[])if(f.invitation||f.state==='received')
    btn(feed,(f.name||'Герой')+(f.invitation?' · вызов':' · дружба'),()=>switchPage('friends'));
   for(const t of career.thanks||[])btn(feed,'Благодарность · № '+Number(t.number),()=>openReplay(t.number)).prepend(art(t.seal+29));
   const x=overview.records?.latest;
   if(x)btn(feed,'Рейтинг '+x.elo+' · '+(x.gain>0?'+':'')+x.gain,()=>switchPage('leaders'));
   if(!feed.childElementCount)feed.textContent='Новых событий нет';
  }catch{feed.textContent='Сеть недоступна. Откройте ещё раз.'}
 }
 function reset(){
  if(!book)return;
  for(const id of ['arena-scene','dispatches','best-day','fighter-sheet','forecast','call-hub'])el(id)?.remove();
  el('actions').prepend(el('queue'));book.remove();book=null;personal=null;delete main.dataset.arena;
  main.querySelectorAll('.page-out').forEach(e=>e.classList.remove('page-out'));
 }
 function mount(client,hero,replay){
  if(book||!hero||!el('actions'))return;
  api=client;profile=hero;openReplay=replay;
  const where=el('overview');
  main.after(el('queue'));
  const scene=document.createElement('div');scene.id='arena-scene';scene.className='arena-scenery';where.before(scene);
  book=document.createElement('nav');book.className='arena-nav';book.setAttribute('aria-label','Арена');where.before(book);
  for(const [key,label] of Object.entries(tabs))btn(book,label,()=>{if(key!==active)switchPage(key)}).dataset.tab=key;
  Array.from(book.children).forEach((tab,i)=>ornament(tab,50+i,20));
  const feed=document.createElement('details');feed.id='dispatches';feed.className='call-box';where.before(feed);
  ornament(add(feed,'summary','События'),56,24);add(feed,'div').id='dispatch-content';feed.ontoggle=()=>{if(feed.open)notices()};
  const forecast=add(el('actions'),'div');forecast.id='forecast';
  const best=document.createElement('div');best.id='best-day';el('chronicle').before(best);
  const hub=el('call-hub');personal=document.createElement('div');personal.id='fighter-sheet';personal.className='call-box';
  el('past').after(personal,hub);
  const economy=add(hub,'label',' Экономия ресурсов');
  const check=document.createElement('input');check.type='checkbox';check.checked=eco();economy.prepend(check);
  check.onchange=()=>{document.documentElement.classList.toggle('hm-economy',check.checked);try{localStorage.setItem('hm-economy',check.checked?'1':'0')}catch{}};
  api.social('highlights').then(({card,day})=>{
   if(!card)return;
   if(day)btn(best,'Бой дня · '+day.first+' — '+day.second,()=>openReplay(day.number));
   else best.textContent='За последние сутки подходящих публичных боёв нет.';
   const preview=add(personal,'div',null,'standard-preview');
   preview.append(face(profile,Math.floor(card.style/384)),flag(card.style));
   add(personal,'h3',el('hero-summary').textContent);
   add(personal,'p','Боёв '+card.played+' · побед '+card.wins+' · поражений '+(card.losses??'—'));
   configure(personal,profile,card,api);
  }).catch(()=>{personal.textContent='Карточка недоступна. Обновите страницу.'});
  switchPage(location.hash==='#history'?'past':/^#(friends|ref=)/.test(location.hash)?'friends':location.hash.startsWith('#replay=')?'chronicle':'duel',false);
  history.replaceState({tab:active},'',location.href);
  const nav=book;
  window.addEventListener('popstate',e=>{
   if(nav!==book)return;
   const nested=[...main.querySelectorAll('details[open]')].reverse().find(d=>d.offsetWidth&&d.id!==active);
   if(nested){nested.open=false;history.pushState({tab:active},'',location.href);return}
   switchPage(e.state?.tab||'duel',false);
  });
 }
 function update(d){
  if(!book)return;
  if(d.forecast)el('forecast').textContent='Подходящих в очереди: '+d.forecast.candidates+' · '+(d.forecast.median?'Медиана недавних поисков: '+Math.ceil(d.forecast.median/1000)+' с':'Недостаточно данных о времени ожидания');
  if(d.forecast)ornament(el('forecast'),57,22);
  if(!d.records)return;
  if(!el('earned')){
   const shelf=add(personal,'div',null,'medals');shelf.id='earned';
   const n=d.records.seasonWins??0;
   add(personal,'p','Побед за сезон: '+n);
   [1,3,5,10,20,50].forEach((goal,i)=>{
    const medal=art(50+i,42);medal.title=goal+' побед за сезон';medal.style.opacity=n>=goal?'1':'.35';
    medal.removeAttribute('aria-hidden');medal.setAttribute('aria-label',medal.title);shelf.append(medal);
   });
  }
  let stats=el('personal-stats');if(!stats){stats=add(personal,'div');stats.id='personal-stats'}
  stats.textContent='Рейтинг '+d.elo+' · серия '+(d.records.current||0)+' · лучшая '+d.records.streak;
 }
 window.HMBanners={reset,replay:n=>openReplay(n),mount,update,art,face,flag,switchPage};
})();
