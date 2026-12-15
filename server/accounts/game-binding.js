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
  async function bind(account,revision,hero){
    const stamp=++generation;
    if(!account||!hero||!Number.isSafeInteger(revision)||revision<0)throw Error('binding');
    const r=await fetcher('/api/v1/save',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error('login');
    const data=await r.json(),profile=read();
    if(stamp!==generation||data.account!==account||identity(profile)!==hero||
       (data.save?.revision??0)!==revision)throw Error('binding_changed');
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
}
