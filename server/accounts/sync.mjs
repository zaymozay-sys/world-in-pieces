// Keep the unacknowledged write immutable. Later full snapshots share one tail.
function equal(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
}
export function sync({game,account,storage,request=fetch}){
  if(!['hm','psr'].includes(game)||!account)throw Error('identity');
  const key='wip-pending-v1:'+game+':'+account;
  const pending=()=>JSON.parse(storage.getItem(key)||'null');
  const put=item=>storage.setItem(key,JSON.stringify(item));
  let running;
  function stage(expected,profile){
    if(!Number.isSafeInteger(expected)||expected<0||!profile)throw Error('invalid');
    if(pending())throw Error('pending_conflict');
    put({account,expected,profile});
  }
  function append(expected,profile){
    const item=pending();
    if(!item)return stage(expected,profile);
    if(!profile||item.account!==account||item.expected!==expected)throw Error('pending_conflict');
    put({...item,tail:profile});
  }
  async function latest(){
    const response=await request('/api/v1/save',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error(response.status===401?'login':'retry');
    const data=await response.json();
    if(data.account!==account)throw Error('account_changed');
    return data.save;
  }
  async function flushQueue(){
    while(true){
      const item=pending();
      if(!item)return {state:'empty'};
      if(item.account!==account)return {state:'account_changed'};
      const {expected,profile}=item;
      const revision=expected+1;
      try{
        const response=await request('/api/v1/save',{method:'PUT',credentials:'same-origin',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({account,expected,profile}),signal:AbortSignal.timeout(15000)});
        const result=await response.json();
        if(response.status===409){
          const remote=await latest();
          if(remote?.revision!==revision||!equal(remote.profile,profile))return {state:'conflict',remote};
        }else{
          if(response.status===401)return {state:'login'};
          if(!response.ok)return {state:response.status>=500?'retry':'blocked',error:result.error};
          if(result.account!==account||result.revision!==revision)return {state:'blocked'};
        }
      }catch(e){return {state:['login','account_changed'].includes(e.message)?e.message:'retry'}}
      const now=pending();
      if(!now||now.account!==account||now.expected!==expected||!equal(now.profile,profile))return {state:'changed'};
      if(now.tail&&!equal(now.tail,profile)){
        put({account,expected:revision,profile:now.tail});
        continue;
      }
      storage.removeItem(key);
      return {state:'saved',revision};
    }
  }
  function flush(){
    if(!running)running=flushQueue().finally(()=>{running=null});
    return running;
  }
  async function resolve(choice,shown,apply){
    const raw=storage.getItem(key);
    if(!raw||running||!['local','remote'].includes(choice))throw Error('invalid_choice');
    const item=JSON.parse(raw);
    const local=item.tail??item.profile;
    if(item.account!==account||!equal(shown.local,local))throw Error('local_changed');
    const remote=await latest();
    if(storage.getItem(key)!==raw)throw Error('local_changed');
    if(!remote)throw Error('remote_changed');
    // A second device may save while the conflict dialog is open. Refresh the
    // conflict without applying either choice; require another confirmation.
    if(!equal(remote,shown.remote))throw Object.assign(Error('remote_changed'),{remote});
    if(choice==='local'){
      put({account,expected:remote.revision,profile:local});
      return flush();
    }
    storage.setItem(key+':before-choice',raw);
    if(apply(remote.profile)!==true)throw Error('apply_failed');
    if(storage.getItem(key)!==raw)throw Error('local_changed');
    storage.removeItem(key);
    return {state:'saved',revision:remote.revision};
  }
  return {stage,append,pending,flush,latest,resolve};
}

// Only attach after the game has bound its local hero to this account and revision.
export function autosave({revision,events=window,onState=()=>{},...options}){
  const q=sync(options);
  let timer,stopped=false,paused=false,delay=1000,inflight;
  function schedule(ms){
    clearTimeout(timer);
    if(!paused&&!stopped)timer=setTimeout(send,ms);
  }
  function send(){
    if(stopped||paused)return;
    if(inflight)return inflight;
    clearTimeout(timer);
    inflight=q.flush().catch(()=>({state:'storage_error'})).then(result=>{
      if(stopped)return result;
      if(result.state==='saved'){revision=result.revision;delay=1000}
      else if(result.state==='retry'){schedule(delay);delay=Math.min(60000,delay*2)}
      else if(result.state!=='empty')paused=true;
      onState(result);
      return result;
    }).finally(()=>{inflight=null});
    return inflight;
  }
  function capture(profile){
    if(stopped||paused||profile.battle||profile.activeBattle||profile.ticket)return false;
    try{
      const item=q.pending();
      q.append(item?.expected??revision,profile);
    }catch{paused=true;onState({state:'storage_error'});return false}
    onState({state:'pending'});
    schedule(500);
    return true;
  }
  const online=()=>schedule(0);
  events.addEventListener('online',online);
  if(q.pending())schedule(0);
  async function resolve(choice,shown,apply){
    if(!paused||stopped)throw Error('not_paused');
    let result;
    try{
      result=await q.resolve(choice,shown,apply);
    }catch(e){
      // The low-level queue still rejects a stale decision. Only the UI adapter
      // converts that rejection into a new, explicitly confirmable conflict.
      if(e.message!=='remote_changed'||!e.remote||stopped)throw e;
      result={state:'conflict',remote:e.remote};
    }
    if(result.state==='saved'){revision=result.revision;paused=false}
    if(result.state==='retry'){paused=false;schedule(delay)}
    onState(result);
    return result;
  }
  return {capture,send,resolve,pending:q.pending,stop(){
    stopped=true;clearTimeout(timer);events.removeEventListener('online',online);
  }};
}
