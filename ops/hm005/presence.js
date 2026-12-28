(()=>{
 const zone=location.pathname.endsWith('battle.html')?'battle':location.pathname.endsWith('arena.html')?'lobby':'game';
 let inFlight=false,lastTouch=0,lastRead=0;
 async function pulse(){
  if(document.hidden||inFlight||Date.now()-lastRead<1000)return;
  lastRead=Date.now();
  const peek=zone==='game'&&lastRead-lastTouch<18000;
  inFlight=true;
  try{const response=await fetch('/qa/hm/hero',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({zone,peek}),signal:AbortSignal.timeout(9000)});
   if(response.ok&&!peek)lastTouch=Date.now();
   const data=response.ok?await response.json():{};
   if(response.ok){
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
     if(typeof MapView!=='undefined')MapView.toast('Друг вызывает вас на Арену. Откройте меню.',5500);
    }
    notice.textContent='Вызовы на Арене · '+data.pending;
   }
  }catch{}finally{inFlight=false}
 }
 let heartbeat;
 function stop(){clearInterval(heartbeat);heartbeat=undefined}
 function resume(){
  if(document.hidden)return stop();
  if(heartbeat===undefined)heartbeat=setInterval(pulse,zone==='game'?6000:20000);
  pulse();
 }
 resume();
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
 const lobby=()=>location.replace('/online/arena.html');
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
  active=false;window.hmMapSearch=false;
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
