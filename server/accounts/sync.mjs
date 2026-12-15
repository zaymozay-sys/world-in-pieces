// One durable queue per signed-in account, game and local hero slot.
// The caller binds a verified revision after loading or explicitly choosing a profile.
export function sync({game,account,storage,request=fetch}){
  if(!['hm','psr'].includes(game)||!account)throw Error('identity');
  const key='wip-pending-v1:'+game+':'+account;
  const pending=()=>JSON.parse(storage.getItem(key)||'null');
  let running;
  function stage(expected,profile){
    if(!Number.isSafeInteger(expected)||expected<0||!profile)throw Error('invalid');
    const old=pending();
    if(old)throw Error('pending_conflict');
    storage.setItem(key,JSON.stringify({account,expected,profile}));
  }
  async function flushQueue(){
    while(true){
      const raw=storage.getItem(key);
      if(!raw)return {state:'empty'};
      const item=JSON.parse(raw);
      if(item.account!==account)return {state:'account_changed'};
      let response,result;
      try{
        response=await request('/api/v1/save',{method:'PUT',credentials:'same-origin',
          headers:{'Content-Type':'application/json'},body:raw,signal:AbortSignal.timeout(15000)});
        result=await response.json();
      }catch{return {state:'retry'}}
      if(response.status===409)return {state:'conflict'};
      if(response.status===401)return {state:'login'};
      if(!response.ok)return {state:response.status>=500?'retry':'blocked',error:result.error};
      if(result.account!==account||result.revision!==item.expected+1)return {state:'blocked'};
      const next=storage.getItem(key);
      if(next===raw){
        storage.removeItem(key);
        return {state:'saved',revision:result.revision};
      }
      // Never advance a different pending snapshot automatically.
      return {state:'pending',revision:result.revision};
    }
  }
  function flush(){
    if(!running)running=flushQueue().finally(()=>{running=null});
    return running;
  }
  return {stage,pending,flush};
}
