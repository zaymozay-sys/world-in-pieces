(()=>{
 const zone=location.pathname.endsWith('battle.html')?'battle':location.pathname.endsWith('arena.html')?'lobby':'game';
 let inFlight=false;
 async function pulse(){
  if(document.hidden||inFlight)return;
  inFlight=true;
  try{const response=await fetch('/qa/hm/hero',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({zone}),signal:AbortSignal.timeout(9000)});
   if(zone==='game'){
    const data=response.ok?await response.json():{};
    const menu=document.getElementById('m-more');
    if(!menu)return;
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
 pulse();setInterval(pulse,20000);
 for(const name of ['pageshow','online','focus'])window.addEventListener(name,pulse);
 document.addEventListener('visibilitychange',pulse);
})();
