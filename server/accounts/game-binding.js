// Executed before each game's storage initialisation. Keep native storage private.
function installGameSync(game) {
  if (typeof window==='undefined'||window.top!==window||typeof location==='undefined')return;
  const arena=game==='psr';
  if(location.origin!==(arena?'https://wiparena.ru':'https://wipgame.ru')||
      new URLSearchParams(location.search).get('dev')==='1')return;
  const store=window.localStorage, fetcher=window.fetch.bind(window);
  const key=arena?'first-among-equals:preview-original:hunt:v1':'gem-match-profile-v2';
  const linkKey='wip-link-1:'+game;
  const read=()=>JSON.parse(store.getItem(key)||'null');
  const identity=p=>arena?p?.id:p?.pid;
  const notify=result=>window.dispatchEvent(new CustomEvent('wip-sync',{detail:{state:result.state,revision:result.revision}}));
  let agent,link,conflict,generation=0;
  function detach(){
    generation++;
    agent?.stop();agent=null;link=null;conflict=null;
  }
  function unlink(){
    detach();
    store.removeItem(linkKey);
  }
  function start(binding){
    detach();
    link=binding;
    const request=(path,opts)=>{
      if(path!=='/api/v1/save'||store.getItem(linkKey)!==JSON.stringify(binding))throw Error('account_changed');
      return fetcher(path,opts);
    };
    agent=autosave({game,storage:store,account:link.account,revision:link.revision,request,
      onState(result){
        if(result.state==='saved'){
          if(store.getItem(linkKey)!==JSON.stringify(binding)){detach();return}
          link={...binding,revision:result.revision};
          store.setItem(linkKey,JSON.stringify(link));
          binding=link;
          conflict=null;
        }
        if(result.state==='conflict'){
          const item=agent.pending();
          conflict={local:item.tail??item.profile,remote:result.remote};
        }
        notify(result);
      }});
  }
  function capture(which,profile){
    if(which!==game||!agent)return;
    if(identity(profile)!==link.hero||store.getItem(linkKey)!==JSON.stringify(link)){detach();return}
    agent.capture(profile);
  }
  // Called only after the player confirms the account, hero and displayed server revision.
  async function bind(account,revision,hero,shown){
    const stamp=++generation;
    if(!account||!hero||!Number.isSafeInteger(revision)||revision<0)throw Error('binding');
    const r=await fetcher('/api/v1/save',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error('login');
    const data=await r.json(),profile=read();
    if(stamp!==generation||data.account!==account||identity(profile)!==hero||
       (data.save?.revision??0)!==revision)throw Error('binding_changed');
    if(profile.battle||profile.ticket||profile.activeBattle)throw Error('busy');
    // When replacing an existing cloud profile, the exact local version
    // confirmed by the player must still be current after the network read.
    if(revision!==0&&shown!==undefined&&!equal(profile,shown))throw Error('binding_changed');
    const item=sync({game,account,storage:store}).pending();
    if(item&&(identity(item.profile)!==hero||item.tail&&identity(item.tail)!==hero))throw Error('pending_hero');
    const binding={account,revision,hero};
    store.setItem(linkKey,JSON.stringify(binding));
    start(binding);
    if(!item&&!equal(profile,data.save?.profile))capture(game,profile);
  }
  window.WipCloud=Object.freeze({bind,unlink,capture,flush:()=>agent?.send(),
    conflict:()=>structuredClone(conflict),
    resolve:(choice,shown,apply)=>agent?.resolve(choice,shown,apply)});
  window.addEventListener('storage',e=>{if(!e.key||e.key===linkKey||e.key===key)detach()});
  window.addEventListener('pagehide',()=>agent?.send());
  const prior=JSON.parse(store.getItem(linkKey)||'null');
  if(prior?.account&&prior.hero&&prior.hero===identity(read())&&Number.isSafeInteger(prior.revision))start(prior);
  function mount(){
    async function api(path,input){
      const r=await fetcher('/api/v1/'+path,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000),
        ...input&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}});
      if(!r.ok)throw Error(r.status===401?'login':r.status===429?'limit':r.status===400?'invalid':'unavailable');
      const result=await r.json();
      if(path==='request'&&typeof result.challenge==='string')return result;
      if(path==='verify'&&result.verified===true){unlink();return result}
      if(!result.account||input&&result.account!==input.account)throw Error('account_changed');
      return result;
    }
    const pending=account=>!!sync({game,account,storage:store}).pending();
    function check(p){
      if(p?.battle||p?.ticket||p?.activeBattle||!equal(read(),p))throw Error('busy');
    }
    function apply(v,p){
      check(p);
      if(!identity(v)||v.battle||v.ticket||v.activeBattle)throw Error('invalid');
      if(p)store.setItem(key+':before-cloud',JSON.stringify(p));
      return arena?window.PSRProgressStore.importSave(JSON.stringify({format:'first-among-equals-hunt',version:1,profile:v}),true)
          :Profile.importSave(JSON.stringify(v),true);
    }
    installCabinet({game,read,api,level:xp=>Hero.levelOf(xp),pending,linked:id=>id===link?.account,
      disconnect:unlink,
      backup:()=>JSON.parse(store.getItem(key+':before-cloud')||'null'),
      conflict:id=>id===link?.account?structuredClone(conflict):null,
      async resolve(choice,shown,p){
        check(p);
        if(!agent||!equal(conflict,shown)||store.getItem(linkKey)!==JSON.stringify(link))throw Error('changed');
        const active=agent;
        const result=await active.resolve(choice,shown,v=>active===agent&&apply(v,p));
        if(active!==agent||result.state!=='saved')throw Error('changed');
        if(choice==='remote'){unlink();location.reload()}
        else if(!equal(p,shown.local))capture(game,read());
      },
      activate(id,rev,p){
        if(rev!==0)check(p);
        else{
          // First upload to an empty account cannot overwrite a cloud hero.
          // Allow normal progress on the same local hero while the dialog is open.
          const current=read();
          if(!identity(p)||identity(current)!==identity(p)||p.battle||p.ticket||p.activeBattle||
             current.battle||current.ticket||current.activeBattle)throw Error('busy');
        }
        return bind(id,rev,identity(p),p);
      },
      async restore(id,revision,p,follow=false){
        const data=await api(follow?'save':'history/'+revision),v=data.save?.profile;
        check(p);
        if(data.account!==id||data.save?.revision!==revision||!identity(v)||pending(id)||
           v.battle||v.activeBattle||v.ticket||link&&link.account!==id||
           store.getItem(linkKey)!==(link?JSON.stringify(link):null))throw Error('changed');
        const old=link;
        unlink();
        const ok=apply(v,p);
        if(!ok&&old){store.setItem(linkKey,JSON.stringify(old));start(old)}
        if(!ok)throw Error('invalid');
        if(follow){
          const next={account:id,revision,hero:identity(v)};
          store.setItem(linkKey,JSON.stringify(next));
        }
        location.reload();
      },
      download(previous=false){
        const profile=previous&&JSON.parse(store.getItem(key+':before-cloud'));
        const data=profile?JSON.stringify(arena?{format:'first-among-equals-hunt',version:1,profile}:profile):arena?window.PSRProgressStore.exportSave():Profile.exportSave();
        if(!data||read()?.battle)throw Error('busy');
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
        a.download=game+'-'+new Date().toISOString().slice(0,10)+'.json';
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      }});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
}
