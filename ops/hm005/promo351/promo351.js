'use strict';
(()=>{
 const el=id=>document.getElementById(id);
 const scenes=[
 ['heroes','Хрупкий мир','Великое Сердце раскололось. Осколки его силы рассыпались по миру. Один из них ждёт тебя.'],
 ['faction','Выбери свой народ','Люди, эльфы, гномы или ящеры? Дай герою имя и открой особое умение своего народа.'],
 ['village','За краем тумана','Каждый шаг открывает новые земли. Загляни в деревню, найди дорогу к башне и узнай, кто охраняет перевал.'],
 ['battle','Камни и магия','Меняй соседние камни местами. Собирай ряды, копи силу для заклинаний и следи за ходами соперника.'],
 ['forge','Огонь кузницы','Из добытых в пути материалов кузнец создаст оружие. Сравни характеристики и реши, какую вещь улучшить.'],
 ['kennel','Верный спутник','Познакомься с питомцами. Выбери, кто отправится с тобой в следующее приключение.'],
 ['tavern','Встречи героев','На открытых землях видны другие игроки. Поприветствуй путника, добавь его в друзья или позови на встречу.'],
 ['arena','Под знамёнами Арены','Войди в здание Арены. Вызови друга на поединок или найди соперника для рейтингового боя.'],
 ['valor','Зал славы','Путь в высшую лигу начинается с первого хода. Твои победы останутся в летописи сражений.']
 ];
 const seen=new Set();
 function track(n){
  if(seen.has(n))return;seen.add(n);
  fetch('/qa/hm/hero',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({promo351:n}),keepalive:true,credentials:'omit'}).catch(()=>{});
 }
 const nav=document.querySelector('nav'),dialog=document.querySelector('dialog');
 let i=0,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,timer,audio,musicTimer,step=0;
 function schedule(){
  clearTimeout(timer);
  el('auto').textContent=playing?'Пауза':'Далее ▶';
  document.body.classList.toggle('paused',!playing||dialog.open||document.hidden);
  if(playing&&!document.hidden&&!dialog.open)timer=setTimeout(()=>show(i+1),8500);
 }
 function show(n){
  i=(n+scenes.length)%scenes.length;
  const [art,name,body]=scenes[i];
  const img=new Image();img.alt='';img.src='p351-'+art+'.webp';
  img.onload=()=>{if(scenes[i][0]===art){const sky=el('sky');sky.replaceChildren(...Array.from(sky.children).slice(-1),img)}};
  el('title').textContent=name;el('copy').textContent=body;
  el('chapter').textContent='ГЛАВА 0'+(i+1)+' / 09';
  el('pet').hidden=i!==5;el('route').hidden=i!==2;
  if(i===5)el('pet').src='p351-fox.webp';
  Array.from(nav.children).forEach((b,j)=>b.setAttribute('aria-current',String(i===j)));
  track(i);if(i===8){playing=false;if(scenes.every((_,j)=>seen.has(j)))track(9)}
  schedule();
 }
 scenes.forEach((s,j)=>{const b=document.createElement('button');b.setAttribute('aria-label',s[1]);b.onclick=()=>show(j);nav.append(b)});
 el('back').onclick=()=>show(i-1);el('next').onclick=()=>show(i+1);
 el('auto').onclick=()=>{playing=!playing;if(playing)show(i+1);else schedule()};
 document.addEventListener('visibilitychange',()=>{schedule();if(audio)document.hidden?audio.suspend():audio.resume()});
 document.addEventListener('keydown',e=>{if(!dialog.open&&['ArrowRight','ArrowLeft'].includes(e.key))show(i+(e.key==='ArrowRight'?1:-1))});
 el('music').onclick=async()=>{
  if(audio){clearInterval(musicTimer);audio.close();audio=null;el('music').setAttribute('aria-pressed','false');return}
  if(!window.AudioContext){el('status').textContent='Музыка недоступна в этом браузере.';return}
  audio=new AudioContext();await audio.resume();
  function chord(){
   if(!audio||document.hidden)return;
   const notes=[[146.83,220,349.23,440],[116.54,174.61,293.66,349.23],[130.81,196,329.63,392],[110,164.81,293.66,329.63]][step++%4];
   notes.forEach((hz,k)=>{
    const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+k*.42;
    o.frequency.value=hz;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.045,t+.24);g.gain.exponentialRampToValueAtTime(.0001,t+4);
    o.connect(g).connect(audio.destination);o.start(t);o.stop(t+4.1);
   });
  }
  chord();musicTimer=setInterval(chord,3100);el('music').setAttribute('aria-pressed','true');
 };
 el('share').onclick=async()=>{
  const url=location.origin+location.pathname;
  try{if(navigator.share)await navigator.share({title:'Хрупкий мир',url});else{await navigator.clipboard.writeText(url);el('status').textContent='Ссылка скопирована.'}}
  catch(e){if(e.name!=='AbortError')el('status').textContent=url}
 };
 document.querySelectorAll('a').forEach(a=>a.onclick=()=>{track(10);try{sessionStorage.setItem('hm351-entry','start')}catch{}});
 window.addEventListener('pagehide',()=>{if(!seen.has(9)&&!seen.has(10))track(16+i)});
 const gems=['ruby','emerald','sapphire','onyx'],names=['Рубин','Изумруд','Сапфир','Оникс'];
 let cells,chosen,hp;
 function render(){
  el('board').replaceChildren();document.querySelector('progress').value=hp;
  cells.forEach((v,j)=>{
   const b=document.createElement('button'),img=new Image();img.src='p351-'+gems[v]+'.webp';img.alt=names[v];
   b.setAttribute('aria-pressed',String(j===chosen));b.disabled=!hp;b.append(img);
   if([1,5].includes(j)&&hp)b.className='help';b.onclick=()=>pick(j);el('board').append(b);
  });
 }
 function round(){
  chosen=-1;cells=[0,1,0,2,2,0,3,1,1,3,2,0,3,2,1,3].map(x=>(x+3-hp)%4);render();
 }
 function reset(){hp=3;round();el('hint').textContent='Учебный бой без наград. Поменяй два подсвеченных камня местами. Собери три ряда.'}
 function pick(j){
  const a=chosen;
  if(a<0||Math.abs(a%4-j%4)+Math.abs((a>>2)-(j>>2))!==1){chosen=a===j?-1:j;render();return}
  [cells[j],cells[a]]=[cells[a],cells[j]];
  const win=cells.some((v,k)=>k%4<2&&v===cells[k+1]&&v===cells[k+2]||k<8&&v===cells[k+4]&&v===cells[k+8]);
  chosen=-1;
  if(!win){[cells[j],cells[a]]=[cells[a],cells[j]];el('hint').textContent='Ряд не сложился. Попробуй подсвеченную пару.';render();return}
  hp--;render();
  if(hp){el('hint').textContent='Попадание! Осталось собрать рядов — '+hp+'.';round()}
  else{el('hint').textContent='Перевал свободен! Создай героя, чтобы продолжить путь.';track(12)}
 }
 el('try').onclick=()=>{reset();dialog.showModal();schedule();track(11)};
 el('again').onclick=reset;el('close').onclick=()=>dialog.close();dialog.onclose=schedule;
 show(0);
})();
