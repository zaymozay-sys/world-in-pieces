/* Same-origin lobby transport for the existing authoritative HM service.
 * No client profile, bearer token or combat calculation is sent. */
(function(root){
  'use strict';
  function create(fetcher=root.fetch.bind(root)){
    async function request(action,body){
      const get=action==='status'||action==='history'||(action==='hero'&&body===undefined);
      const response=await fetcher('/qa/hm/'+action,{method:get?'GET':'POST',credentials:'same-origin',signal:AbortSignal.timeout(12000),cache:'no-store',...(get?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})})});
      const data=await response.json();
      if(action==='command'&&response.status===409&&data.view)return data;
      if(!response.ok)throw Object.assign(new Error(data.reason||'network-error'),{status:response.status});
      return data;
    }
    return Object.freeze({
      status:()=>request('status'),
      action:cmd=>request('hero',cmd),
      hero:()=>request('hero'),
      createHero:({name,faction,gender})=>request('hero',{name,faction,gender}),
      queue:()=>request('queue'),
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

