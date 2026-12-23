(function(){
 'use strict';
 if(typeof HMAccountClient!=='object'||typeof document==='undefined')return;
 if(/\/arena\.html$/.test(location.pathname))return;
 const account=HMAccountClient.create();
 const button=document.createElement('button');
 button.id='hm-account-button';
 button.type='button';
 button.textContent='Аккаунт';
 button.addEventListener('click',open);
 function place(){
  const tools=document.getElementById('map-tools');
  if(tools&&!tools.contains(button)){
   button.className='mt-head';
   button.style.cssText='display:block!important';
   tools.prepend(button);
  }else if(!button.isConnected){
   button.style.cssText='position:fixed;z-index:2147483646;right:8px;bottom:max(8px,env(safe-area-inset-bottom));background:#251c13;color:#ffe3ab;border:1px solid #a58350;border-radius:8px;padding:9px;font:600 14px system-ui';
   document.body.append(button);
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',place,{once:true});
 else place();
 window.addEventListener('wip-game-ready',place,{once:true});
 function el(tag,text){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  return node;
 }
 function open(){
  if(document.getElementById('hm-account-dialog'))return;
  const dialog=el('dialog');
  dialog.id='hm-account-dialog';
  dialog.style.cssText='background:#211b14;color:#ffe3ab;padding:22px;border:1px solid #ba9854;max-width:min(520px,92vw);width:100%;font:16px system-ui';
  const title=el('h2','Аккаунт');
  title.style.margin='0 0 12px';
  const status=el('p','Загрузка…');
  status.setAttribute('role','status');
  status.style.minHeight='1.5em';
  const content=el('div');
  const close=el('button','Закрыть');
  close.type='button';
  close.style.cssText='background:none;color:#ebcd94;border:1px solid #644c32;border-radius:6px;padding:8px 12px';
  close.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove());
  dialog.append(title,status,content,close);
  document.body.append(dialog);
  if(typeof dialog.showModal==='function')dialog.showModal();
  else dialog.setAttribute('open','');
  let accountId=null,busy=false;
  async function load(){
   const data=await account.devices();
   if(typeof data.account!=='string'||!data.account)throw Error('network');
   accountId=data.account;
   content.replaceChildren();
   const email=el('p','Почта: '+data.email);
   const consent=el('p',data.consent
    ?'Согласие на обработку данных: редакция '+data.consent.version+', '+new Date(data.consent.acceptedAt).toLocaleString('ru-RU')
    :'Согласие на обработку данных не зафиксировано.');
   const listTitle=el('h3','Сеансы');
   listTitle.style.margin='14px 0 6px';
   const list=el('div');
   let hasOther=false;
   for(const dev of data.devices||[]){
    if(!dev.current)hasOther=true;
    const row=el('div');
    row.style.cssText='display:flex;gap:8px;align-items:center;justify-content:space-between;padding:6px 0;border-top:1px solid #644c32';
    const when=dev.createdAt?new Date(dev.createdAt).toLocaleString('ru-RU'):'';
    row.append(el('span',(dev.device||'Устройство')+' · '+(dev.game==='hm'?'Хрупкий мир':'Арена')+(when?' · '+when:'')+(dev.current?' · текущий':'')));
    if(!dev.current){
     const stop=el('button','Завершить');
     stop.type='button';
     stop.style.cssText='background:none;color:#ebcd94;border:1px solid #644c32;border-radius:6px;padding:6px 10px;white-space:nowrap';
     stop.onclick=()=>run(async()=>{await account.revoke(accountId,dev.id);await load();});
     row.append(stop);
    }
    list.append(row);
   }
   if(!list.children.length)list.append(el('p','Других активных сеансов нет.'));
   content.append(email,consent,listTitle,list);
   if(hasOther){
    const others=el('button','Завершить другие сеансы');
    others.type='button';
    others.style.cssText='background:none;color:#ebcd94;border:1px solid #644c32;border-radius:6px;padding:8px 12px;margin:10px 6px 0 0';
    others.onclick=()=>run(async()=>{await account.revoke(accountId,'others');await load();});
    content.append(others);
   }
   const logout=el('button','Выйти на этом устройстве');
   logout.type='button';
   logout.style.cssText='background:none;color:#ebcd94;border:1px solid #644c32;border-radius:6px;padding:8px 12px;margin:10px 0 0';
   logout.onclick=()=>run(async()=>{await account.logout();try{sessionStorage.removeItem('hm-arena-auth-pending-v1')}catch{}location.replace('/online/arena.html#start');});
   content.append(logout);
   status.textContent='';
  }
  async function run(fn){
   if(busy)return;
   busy=true;
   for(const b of dialog.querySelectorAll('button'))b.disabled=true;
   try{await fn();}
   catch(e){
    if(e.status===401){dialog.close();location.replace('/online/arena.html#start');return;}
    status.textContent=HMAccountClient.mapError(e,{stage:'verify'});
   }
   finally{
    busy=false;
    for(const b of dialog.querySelectorAll('button'))b.disabled=false;
   }
  }
  run(load);
 }
})();
