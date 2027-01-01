(function(){
 'use strict';
 if(typeof HMAccountClient!=='object'||typeof document==='undefined')return;
 if(/\/arena\.html$/.test(location.pathname))return;
 const account=HMAccountClient.create();
 const localEntry=!/^\/online(?:\/|$)/.test(location.pathname||'/');
 const pendingKey='hm-arena-auth-pending-v1';
 const button=document.createElement('button');
 button.id='hm-account-button';
 button.type='button';
 button.textContent='Аккаунт';
 button.addEventListener('click',open);
 const small='background:none;color:#ebcd94;border:1px solid #644c32;border-radius:6px;padding:6px 10px;white-space:nowrap';
 async function leave(){
  if(!confirm('Выйти из аккаунта на этом устройстве? После выхода можно войти другой почтой.'))return;
  if(!window.hmVerifyExit)throw Error('Дождитесь загрузки героя.');
  if(window.hmExiting)return;
  window.hmExiting=true;
  const inert=document.body.inert;
  document.body.inert=true;
  try{
   await window.hmVerifyExit();
   await account.logout();
  }finally{document.body.inert=inert;window.hmExiting=false}
  rememberPending(null);
  location.replace('/online/arena.html#start');
 }
 function place(){
  const panel=document.getElementById('mm-sub-account');
  if(panel){
   document.getElementById('mm-account').hidden=false;
   const current=()=>{const h=document.getElementById('hm-active-name');if(h&&typeof Profile!=='undefined'&&Profile.data?.name)h.textContent='Герой · '+Profile.data.name};
   if(!panel.contains(button)){
    panel.append(button);
    if(!localEntry){
     const change=document.createElement('button');
     change.type='button';change.textContent='Сменить аккаунт';change.id='hm-switch-account';
     change.onclick=async()=>{
      change.disabled=true;
      try{await leave()}catch(e){alert(e.message)}finally{change.disabled=false}
     };
     const hero=el('p');hero.id='hm-active-name';
     panel.append(hero,change);
    }
   }
   current();return;
  }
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
 function formatDate(value){
  if(!value)return '';
  const date=new Date(value);
  return Number.isNaN(date.getTime())?'':date.toLocaleString('ru-RU');
 }
 function readPending(){
  try{
   const pending=JSON.parse(sessionStorage.getItem(pendingKey)||'null');
   if(pending&&typeof pending.challenge==='string'&&pending.challenge&&typeof pending.email==='string'&&pending.email&&Number.isFinite(pending.at)&&Date.now()-pending.at<=900000)return pending;
  }catch{}
  return null;
 }
 function rememberPending(value){
  try{
   if(value)sessionStorage.setItem(pendingKey,JSON.stringify(value));
   else sessionStorage.removeItem('hm-arena-auth-pending-v1');
  }catch{}
 }
 function open(){
  if(document.getElementById('hm-account-dialog'))return;
  const dialog=el('dialog');
  dialog.id='hm-account-dialog';
  dialog.style.cssText='background:#211b14;color:#ffe3ab;padding:22px;border:1px solid #ba9854;max-width:min(560px,94vw);width:100%;font:16px system-ui';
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
  let accountId=null,busy=false,confirmRevision=null,latestRevision=null,savesAvailable=false,saves=[];
  function action(label,style){
   const node=el('button',label);
   node.type='button';
   node.style.cssText=style||small;
   return node;
  }
  function field(labelText,input){
   const label=el('label',labelText);
   label.style.cssText='display:block;margin-top:10px';
   input.style.cssText='display:block;width:100%;margin-top:4px;box-sizing:border-box;padding:10px;background:#17120e;color:#fff2ce;border:1px solid #85623c;border-radius:6px;font:inherit';
   label.append(input);
   return label;
  }
  function showLogin(){
   content.replaceChildren();
   const intro=el('p','Вход и регистрация по почте. Новый аккаунт создаётся автоматически после подтверждения кода из письма.');
   const form=el('form');
   const email=el('input');
   email.type='email';
   email.id='hm-account-email';
   email.required=true;
   email.maxLength=254;
   email.autocomplete='email';
   const consentRow=el('label');
   consentRow.id='hm-account-consent-row';
   consentRow.hidden=true;
   consentRow.style.cssText='display:flex;gap:8px;align-items:flex-start;margin-top:12px';
   const consent=el('input');
   consent.type='checkbox';
   consent.id='hm-account-consent';
   consent.style.cssText='width:auto;margin-top:3px';
   const consentText=el('span','Согласен на обработку данных для входа и облачных сохранений ');
   const consentVersionText=el('span','');
   consentRow.append(consent,consentText,consentVersionText);
   const pinRow=el('label','Код из письма');
   pinRow.id='hm-account-pin-row';
   pinRow.hidden=true;
   pinRow.style.cssText='display:block;margin-top:10px';
   const codeInput=el('input');
   codeInput.type='text';
   codeInput.id='hm-account-code';
   codeInput.inputMode='numeric';
   codeInput.autocomplete='one-time-code';
   codeInput.maxLength=12;
   codeInput.style.cssText='display:block;width:100%;margin-top:4px;box-sizing:border-box;padding:10px;background:#17120e;color:#fff2ce;border:1px solid #85623c;border-radius:6px;font:inherit';
   pinRow.append(codeInput);
   const submit=action('Получить код','background:#d5b36c;color:#241a10;border:1px solid #b18a48;border-radius:6px;padding:9px 12px;margin-top:12px;font-weight:600');
   submit.type='submit';
   const reset=action('Изменить адрес');
   reset.type='button';
   reset.hidden=true;
   reset.style.marginTop='12px';
   const note=el('p','Регистрация выполняется автоматически при первом входе по этой почте. Прогресс хранится на сервере и доступен на других устройствах после входа.');
   note.style.cssText='opacity:.8;font-size:14px';
   form.append(field('Электронная почта',email),consentRow,pinRow,note,submit,reset);
   const promo=el('a','Посмотреть мир и попробовать бой');
   promo.href='/online/promo351.html';
   promo.style.cssText='display:block;text-align:center;color:#ffdb87;padding:12px 0';
   content.append(intro,form,promo);
   let challenge=null,consentVersion=null,loginBusy=false;
   function setConsent(version){
    consentVersion=version;
    consentRow.hidden=!version;
    consentVersionText.textContent=version?'(редакция '+version+')':'';
   }
   function step(value){
    challenge=value;
    email.readOnly=!!value;
    pinRow.hidden=!value;
    reset.hidden=!value;
    codeInput.required=!!value;
    codeInput.value='';
    submit.textContent=value?'Войти':'Получить код';
   }
   reset.onclick=()=>{
    rememberPending(null);
    step(null);
    status.textContent='Введите почту, чтобы войти или зарегистрироваться.';
    email.focus();
   };
   form.onsubmit=async event=>{
    if(event&&typeof event.preventDefault==='function')event.preventDefault();
    if(loginBusy)return;
    loginBusy=true;
    const controls=[submit,reset,consent];
    for(const control of controls)control.disabled=true;
    try{
     if(!challenge){
      const address=email.value.trim();
      const data=await account.request(address);
      if(!data||typeof data.challenge!=='string'||!data.challenge)throw Error('network');
      rememberPending({challenge:data.challenge,email:address,at:Date.now()});
      step(data.challenge);
      status.textContent='Введите код из письма.';
      codeInput.focus();
     }else{
      if(consentVersion&&!consent.checked){
       status.textContent=HMAccountClient.mapError({code:'consent_required'},{stage:'verify'});
       return;
      }
      const consentPayload=consentVersion?HMAccountClient.consentPayload(consentVersion,true):undefined;
      await account.verify(challenge,codeInput.value.trim(),consentPayload);
      rememberPending(null);
      challenge=null;
      await load();
      status.textContent='Вход выполнен. Облачные сохранения и сеансы загружены.';
     }
    }catch(e){
     if(e&&(e.code==='consent_required'||e.message==='consent_required')&&typeof account.status==='function'){
      try{
       const info=await account.status();
       setConsent(info&&typeof info.consentVersion==='string'&&info.consentVersion?info.consentVersion:null);
      }catch{}
     }
     status.textContent=HMAccountClient.mapError(e,{stage:challenge?'verify':'request'});
    }finally{
     loginBusy=false;
     for(const control of controls)control.disabled=false;
    }
   };
   const pending=readPending();
   if(pending){
    email.value=pending.email;
    step(pending.challenge);
    status.textContent='Введите ранее полученный код из письма.';
   }else{
    status.textContent='Введите почту, чтобы войти или зарегистрироваться.';
   }
   if(typeof account.status==='function'){
    Promise.resolve().then(async()=>{
     try{
      const info=await account.status();
      setConsent(info&&typeof info.consentVersion==='string'&&info.consentVersion?info.consentVersion:null);
     }catch{}
    });
   }
  }
  function renderSaves(box){
   box.replaceChildren();
   const savesTitle=el('h3','Облачные сохранения');
   savesTitle.style.margin='14px 0 6px';
   box.append(savesTitle);
   if(!savesAvailable){
    box.append(el('p','История сохранений временно недоступна.'));
    return;
   }
   if(!saves.length){
    box.append(el('p','Сохранений пока нет.'));
    return;
   }
   const latest=latestRevision;
   for(const save of saves){
    const row=el('div');
    row.style.cssText='display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:6px 0;border-top:1px solid #644c32';
    const info=el('div');
    info.style.cssText='min-width:0;overflow-wrap:anywhere';
    const parts=['Ревизия '+save.revision,save.name||'Без имени'];
    if(save.xp!==null)parts.push(save.xp+' опыта');
    if(save.wins!==null)parts.push(save.wins+' побед');
    const when=formatDate(save.savedAt);
    if(when)parts.push(when);
    if(save.revision===latest)parts.push('текущее');
    info.append(el('span',parts.join(' · ')));
    row.append(info);
    if(save.revision!==latest){
     if(confirmRevision===save.revision){
      const actions=el('div');
      actions.style.cssText='display:flex;gap:6px;flex:0 0 auto';
      const confirm=action('Подтвердить','background:#d5b36c;color:#241a10;border:1px solid #b18a48;border-radius:6px;padding:6px 10px;white-space:nowrap');
      confirm.setAttribute('aria-label','Подтвердить восстановление ревизии '+save.revision);
      confirm.onclick=()=>run(()=>restoreSave(save.revision));
      const cancel=action('Отмена');
      cancel.onclick=()=>{confirmRevision=null;status.textContent='';renderSaves(box);};
      actions.append(confirm,cancel);
      row.append(actions);
     }else{
      const restore=action('Восстановить');
      restore.setAttribute('aria-label','Восстановить ревизию '+save.revision);
      restore.onclick=()=>{
       confirmRevision=save.revision;
       renderSaves(box);
       status.textContent='Восстановить сохранение ревизии '+save.revision+'? Текущее сохранение (ревизия '+latest+') останется в истории, а восстановление создаст новую ревизию.';
      };
      row.append(restore);
     }
    }
    box.append(row);
   }
  }
  async function restoreSave(source){
   const expected=latestRevision;
   if(!Number.isSafeInteger(expected)||expected<1||source>=expected){
    const error=Error('invalid_revision');
    error.code='invalid_revision';error.status=0;
    throw error;
   }
   const result=await account.restore(accountId,expected,source);
   if(!result||result.account!==accountId||!Number.isSafeInteger(result.revision)||result.revision!==expected+1){
    const error=Error('revision_conflict');
    error.code='revision_conflict';error.status=0;
    throw error;
   }
   confirmRevision=null;
   await load();
   status.textContent='Сохранение ревизии '+source+' восстановлено как новая ревизия '+result.revision+'. Перезагрузите игру, чтобы загрузить восстановленный прогресс.';
  }
  async function load(){
   confirmRevision=null;
   const data=await account.devices();
   if(typeof data.account!=='string'||!data.account)throw Error('network');
   if(accountId&&data.account!==accountId){
    const error=Error('account_changed');
    error.code='account_changed';error.status=403;
    throw error;
   }
   accountId=data.account;
   let nextSaves=[],available=false;
   try{
    const payload=await account.history();
    if(payload&&typeof payload==='object'&&payload.account===accountId&&Array.isArray(payload.history)){
     const rows=[];
     let valid=true;
     for(const item of payload.history){
      if(!item||typeof item!=='object'||!Number.isSafeInteger(item.revision)||item.revision<1){valid=false;break;}
      rows.push({
       revision:item.revision,
       savedAt:typeof item.savedAt==='string'?item.savedAt:null,
       name:typeof item.name==='string'?item.name.slice(0,80):'',
       xp:Number.isFinite(item.xp)&&item.xp>=0?item.xp:null,
       wins:Number.isFinite(item.wins)&&item.wins>=0?item.wins:null
      });
     }
     if(valid){
      rows.sort((a,b)=>b.revision-a.revision);
      for(let i=1;i<rows.length;i++)if(rows[i].revision===rows[i-1].revision)valid=false;
      if(valid){nextSaves=rows;available=true;}
     }
    }
   }catch(e){
    if(e&&(e.status===401||e.status===403))throw e;
   }
   saves=nextSaves;
   savesAvailable=available;
   latestRevision=available&&saves.length?saves[0].revision:null;
   content.replaceChildren();
   const email=el('p','Почта: '+(localEntry?data.email:String(data.email).replace(/^(.).*@/,'$1***@')));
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
    row.style.cssText='display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:6px 0;border-top:1px solid #644c32';
    const when=formatDate(dev.createdAt);
    row.append(el('span',(dev.device||'Устройство')+' · '+(dev.game==='hm'?'Хрупкий мир':'Арена')+(when?' · '+when:'')+(dev.current?' · текущий':'')));
    if(!dev.current){
     const stop=action('Завершить');
     stop.onclick=()=>run(async()=>{await account.revoke(accountId,dev.id);await load();});
     row.append(stop);
    }
    list.append(row);
   }
   if(!list.children.length)list.append(el('p','Других активных сеансов нет.'));
   content.append(email,consent,listTitle,list);
   if(hasOther){
    const others=action('Завершить другие сеансы');
    others.style.margin='10px 6px 0 0';
    others.onclick=()=>run(async()=>{await account.revoke(accountId,'others');await load();});
    content.append(others);
   }
   const savesBox=el('div');
   const sync=el('p',window.hmProgressStatus||'Проверка сохранения…');
   sync.id='hm-progress-status';sync.setAttribute('role','status');savesBox.append(sync);
   renderSaves(savesBox);
   content.append(savesBox);
   const logout=action('Выйти на этом устройстве');
   logout.id='hm-leave-session';
   logout.style.margin='10px 0 0';
   logout.onclick=()=>run(async()=>{
    if(!localEntry)return leave();
    await account.logout();
    rememberPending(null);
    if(localEntry){showLogin();return;}
    location.replace('/online/arena.html#start');
   });
   content.prepend(logout);
   status.textContent='';
  }
  async function run(fn){
   if(busy)return;
   busy=true;
   for(const b of dialog.querySelectorAll('button'))b.disabled=true;
   try{await fn();}
   catch(e){
    if(e.status===401){
     if(localEntry){showLogin();return;}
     dialog.close();
     location.replace('/online/arena.html#start');
     return;
    }
    if(e.code==='revision_conflict'||e.code==='missing_revision'){
     confirmRevision=null;
     try{await load();}catch{}
     status.textContent=HMAccountClient.mapError(e);
     return;
    }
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
