/* Same-origin lobby transport for the existing authoritative HM service.
 * No client profile, bearer token or combat calculation is sent. */
(function(root){
  'use strict';
  // A legacy root worker can ignore Request.cache and replay another session.
  // Wait for the narrower worker to claim this page before the first API call.
  async function direct(){
    const sw=root.navigator?.serviceWorker;
    const url=root.location?.origin+'/online/arena-sw.js';
    if(!sw?.controller||sw.controller.scriptURL===url)return;
    await sw.register(url,{scope:'/online/',updateViaCache:'none'});
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>finish(Error('worker-timeout')),8000);
      function finish(error){
        clearTimeout(timeout);
        sw.removeEventListener('controllerchange',check);
        if(error)reject(error);else resolve();
      }
      function check(){if(sw.controller?.scriptURL===url)finish();}
      sw.addEventListener('controllerchange',check);
      check();
    });
  }
  function create(fetcher=root.fetch.bind(root)){
    let offset=0,latency=null;
    async function request(action,body,known){
      const start=Date.now();
      await direct();
      const get=action==='status'||action==='history'||(action==='hero'&&body===undefined);
      const response=await fetcher('/qa/hm/'+action,{method:get?'GET':'POST',credentials:'same-origin',signal:AbortSignal.timeout(12000),cache:'no-store',...(get?(known?{headers:{'X-HM-View':known}}:{}):{headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})})});
      const data=await response.json();
      const end=Date.now();
      latency=Math.max(0,end-start);
      const server=Date.parse(response.headers?.get?.('date'));
      if(Number.isFinite(server))offset=server+500-(start+end)/2;
      if(action==='command'&&response.status===409&&data.view)return data;
      if(!response.ok)throw Object.assign(new Error(data.reason||'network-error'),{status:response.status});
      return data;
    }
    return Object.freeze({
      now:()=>Date.now()+offset,latency:()=>latency,
      status:known=>request('status',undefined,known),
      hero:()=>request('hero'),
      social:(action,code)=>request('hero',{social:{action,code}}),
      queue:options=>request('queue',options),
      invite:()=>request('invite'),
      accept:code=>{if(!/^[a-f0-9]{32}$/.test(code))throw new Error('invalid-invite');return request('accept',{code});},
      leave:()=>request('leave'),
      command:cmd=>request('command',cmd),
      rematch:matchId=>request('rematch',{matchId}),
      history:()=>request('history'),
      invitationURL:code=>{if(!/^[a-f0-9]{32}$/.test(code))throw new Error('invalid-invite');const url=new URL('/online/arena.html',root.location.origin);url.hash='invite='+code;return url.href;}
    });
  }
  root.HMNetworkLobby=Object.freeze({create});
})(globalThis);

