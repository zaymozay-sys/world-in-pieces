(()=>{
 const zone=location.pathname.endsWith('battle.html')?'battle':location.pathname.endsWith('arena.html')?'lobby':'game';
 let inFlight=false;
 async function pulse(){
  if(document.hidden||inFlight)return;
  inFlight=true;
  try{await fetch('/qa/hm/hero',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({zone}),signal:AbortSignal.timeout(9000)})}catch{}finally{inFlight=false}
 }
 pulse();setInterval(pulse,20000);
 for(const name of ['pageshow','online','focus'])window.addEventListener(name,pulse);
 document.addEventListener('visibilitychange',pulse);
})();
