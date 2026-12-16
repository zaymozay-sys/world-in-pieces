// One native modal per game. Only static markup goes through innerHTML.
function installCabinet({game,read,level,api,linked,pending,activate,disconnect,restore,download,backup=()=>null,conflict=()=>null,resolve,asset=x=>x,demo=false}){
 const arena=game==='psr',title=arena?'Первый среди равных':'Хрупкий мир';
 const host=document.createElement('div');
 host.id='wip-cabinet';
 document.body.append(host);
 const root=host.attachShadow({mode:'open'});
 root.innerHTML=`<style>
 :host{all:initial}*{box-sizing:border-box}
 dialog{--ink:${arena?'#0b1424':'#101d1c'};--accent:${arena?'#a3ddff':'#f7cf83'};--line:${arena?'#385171':'#5a513c'};--mute:${arena?'#bbcadd':'#c4cabe'};
 color:#fff4db;background:linear-gradient(120deg,#ffffff07,transparent),var(--ink);border:1px solid var(--accent);border-radius:${arena?'7px':'21px'};
 box-shadow:0 20px 90px #000b,0 0 0 4px var(--ink);padding:0;width:min(664px,94vw);max-width:none;max-height:92vh;max-height:92dvh;
 font:15px/1.45 system-ui,sans-serif;overflow:auto;overscroll-behavior:contain;text-align:left;overflow-wrap:anywhere;color-scheme:dark}
 dialog::backdrop{background:#04080cd9;backdrop-filter:blur(5px)}
 header{background:linear-gradient(90deg,#060e16ef,transparent 135%),linear-gradient(0deg,var(--ink),transparent 58%),var(--art) center 43%/cover;padding:20px 24px}
 .cap{font:600 12px/1.4 system-ui;letter-spacing:.15em;text-transform:uppercase;color:var(--accent);margin-right:38px}
 .hero,.row,.actions{display:flex;align-items:center;gap:16px}.hero{margin-top:20px;text-shadow:0 2px 5px black}
 img{width:94px;aspect-ratio:1;object-fit:cover;object-position:center top;border:2px solid var(--accent);border-radius:${arena?'15%':'50%'};box-shadow:0 0 0 4px #060e16aa,0 0 0 5px #ffeac15e;background:var(--ink)}
 .copy{flex:1;min-width:0}h1,h2{font:normal 32px/1.12 Georgia,serif;margin:0 0 6px;color:#fff2d4}h2{font-size:23px;margin:0 0 12px}
 small,p{display:block;font-size:14px;color:var(--mute);margin:4px 0}progress{display:block;width:min(100%,260px);height:8px;accent-color:var(--accent);margin-top:8px}
 button{font:600 14px system-ui;cursor:pointer;min-height:44px;background:#ffffff08;color:var(--accent);border:1px solid var(--line);border-radius:8px;padding:8px 14px;touch-action:manipulation}
 button:focus-visible{outline:3px solid white;outline-offset:-3px}button:hover{background:#ffffff17}button:active{transform:translateY(1px)}
 form{margin:14px 0}input{display:block;width:100%;margin:6px 0;padding:12px;font:16px system-ui;background:#0003;color:inherit;border:1px solid var(--line);border-radius:8px}
 input:focus-visible{outline:2px solid var(--accent)}button:disabled{opacity:.65}
 button.primary{background:var(--accent);color:var(--ink)}button.warn{color:#ffb99b}#close{position:absolute;top:8px;right:8px;width:44px;font-size:22px;background:#08101ccb}
 nav{display:grid;grid-template-columns:repeat(3,1fr);border-block:1px solid var(--line);background:#0002}
 nav button{display:flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:0;min-height:54px;color:var(--mute)}
 nav [aria-pressed=true]{color:var(--accent);box-shadow:inset 0 -2px var(--accent);background:linear-gradient(transparent,#ffffff0e)}
 svg{width:22px;height:22px;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round;fill:none;flex:none}
 main{padding:22px 24px;min-height:220px}.row{padding:14px 0;border-top:1px solid var(--line);gap:12px}.row svg{color:var(--accent)}
 .actions{flex-wrap:wrap;gap:8px;margin-top:12px}b{font-weight:600}output{display:block;color:var(--accent);margin-bottom:12px}output:empty{display:none}
 @media(max-width:510px){header,main{padding:16px}img{width:70px}.hero{gap:14px}h1{font-size:25px}nav button{flex-direction:column;padding:8px 1px;font-size:12px;gap:4px}
 .row{flex-wrap:wrap;gap:8px}.row .copy{min-width:calc(100% - 36px)}.row button,.actions button{flex:1 1 auto}.cap{font-size:10px}small,p{font-size:13px}}
 @media(max-height:470px){header{padding:10px 16px}.hero{margin-top:6px}img{width:54px}h1{font-size:21px}nav button{min-height:44px}main{padding:12px 16px}}
 </style><dialog aria-label="Личный кабинет"><header><div class="cap"></div><button id="close" aria-label="Закрыть">×</button>
 <div class="hero"><img alt=""><div class="copy"><h1></h1><div id="stats"></div><progress aria-label="Прогресс уровня"></progress><small id="xp"></small></div></div></header>
 <nav aria-label="Разделы кабинета"></nav><main><output role="status"></output><section></section></main></dialog>`;
 const $=s=>root.querySelector(s),dialog=$('dialog'),panel=$('section'),out=$('output');
 $('.cap').textContent=(demo?'Демо · ':'')+title+'  /  Кабинет';
 $('header').style.setProperty('--art','url("'+asset(arena?'art/psr/approved-hall.webp':'art/ui/bg-village.webp')+'")');
 const paths=['M12 2 3 6v6q0 6 9 10 9-4 9-10V6Z M8 12l3 3 5-6','M3 3h15l3 3v15H3Z M7 3v6h9V3 M7 21v-8h10v8','M12 16H2V4h18v4 M5 20h7 M15 10h7v12h-7Z M18 19h1'];
 function el(parent,tag,text,cls){
   const n=document.createElement(tag);if(cls)n.className=cls;
   if(text!=null)n.textContent=text;parent.append(n);return n;
 }
 function icon(parent,i){parent.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[i]+'"/></svg>')}
 function button(parent,label,fn,cls){const b=el(parent,'button',label,cls);b.type='button';b.onclick=fn;return b}
 function row(i,label,note,action,fn){
   const r=el(panel,'div',null,'row');icon(r,i);
   const c=el(r,'div',null,'copy');el(c,'b',label);el(c,'small',note);if(action)button(r,action,fn);
 }
 const date=t=>new Date(t).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'});
 const info=p=>'Ур. '+level(p.xp||0).level+' · Побед '+(p.wins||0)+' · '+(p.xp||0)+' опыта';
 let tab=0,stamp=0,busy=false;
 const tabs=['Профиль','Сохранения','Устройства'].map((label,i)=>{
   const b=button($('nav'),label,()=>{if(!busy)show(i)});icon(b,i);return b;
 });
 function portrait(p){
   const race=['elf','human','dwarf','lizard'].includes(p?.faction)?p.faction:'human';
   $('img').src=asset('art/heroes/'+race+'-'+(p?.gender==='f'?'f':'m')+'-portrait.webp');
   $('h1').textContent=p?.name||'Путник';
   $('#stats').textContent=p?'Уровень '+level(p.xp||0).level+'  ·  Побед '+(p.wins||0):'Герой ещё не создан';
   const v=level(p?.xp||0);$('progress').hidden=!p;$('progress').max=v.need||1;$('progress').value=v.into||0;
   $('#xp').textContent=p?(p.xp||0).toLocaleString('ru-RU')+' опыта':'';
 }
 function confirmAction(label,message,fn){
   stamp++;panel.replaceChildren();out.textContent='';
   el(panel,'h2',label+'?');el(panel,'p',message);
   const a=el(panel,'div',null,'actions');
   button(a,'Отмена',()=>show(tab)).focus();
   button(a,'Подтвердить',async()=>{
     if(busy)return;
     busy=true;panel.inert=true;out.textContent='Выполняем…';
     try{await fn();show(tab,'Готово')}
     catch(e){
       const messages={busy:'Герой изменился или идёт бой. Завершите бой, обновите сведения и подтвердите действие снова.',
         binding_changed:'Герой или облачная версия изменились. Проверьте обновлённые сведения и подтвердите снова.',
         changed:'Версия сохранения изменилась. Проверьте обновлённые сведения.',
         pending_hero:'Есть неотправленное сохранение другого героя. Сначала сохраните его отдельно.',
         login:'Сеанс завершён. Войдите снова.'};
       show(tab,messages[e?.message]||'Действие не завершено. Проверьте связь, состояние боя и версии сохранений.');
     }
     finally{busy=false;panel.inert=false}
   },'primary');
 }
 function loginForm(){
   const form=el(panel,'form'),label=el(form,'label','Адрес электронной почты');
   const field=el(form,'input');
   field.id=label.htmlFor='wip-login';
   field.required=true;field.type='email';field.autocomplete='email';field.maxLength=254;
   field.placeholder='player@example.com';
   const tip=el(form,'p','Один адрес для обеих игр. При первом входе создадим учётную запись. Прогресс каждой игры хранится отдельно.');
   const actions=el(form,'div',null,'actions');
   const submit=el(actions,'button','Получить код','primary');
   submit.type='submit';
   let challenge='';
   const back=button(actions,'Другой адрес',()=>show(0));back.hidden=true;
   form.onsubmit=async e=>{
     e.preventDefault();
     if(busy)return;
     busy=true;submit.disabled=back.disabled=field.disabled=true;
     const value=field.value.trim();
     out.textContent=challenge?'Проверяем код…':'Отправляем письмо…';
     try{
       if(!challenge){
         challenge=(await api('request',{email:value})).challenge;
         label.textContent='Код из письма';
         tip.textContent='Письмо отправлено на '+value+'. Код действует 10 минут.';
         field.type='text';field.inputMode='numeric';field.autocomplete='one-time-code';
         field.maxLength=6;field.pattern='[0-9]{6}';field.value='';field.placeholder='000000';
         submit.textContent='Войти';back.hidden=false;out.textContent='';
       }else{
         await api('verify',{challenge,code:value});
         show(0,'Вход выполнен. Выберите сохранение, чтобы подключить синхронизацию.');
       }
     }catch(err){
       out.textContent=err.message==='limit'?'Слишком много запросов. Попробуйте позже.':
         err.message==='invalid'?(challenge?'Код неверен или истёк. Проверьте письмо или запросите новый код.':'Проверьте адрес почты.'):'Вход временно недоступен. Можно продолжить игру на устройстве.';
       if(challenge){back.textContent='Запросить новый код';field.value=''}
     }finally{
       busy=false;submit.disabled=back.disabled=field.disabled=false;
       if(field.isConnected)field.focus();
     }
   };
 }
 async function show(i,message=''){
   const n=++stamp;tab=i;dialog.scrollTop=0;
   tabs.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
   panel.replaceChildren();out.textContent=message;
   const p=read();portrait(p);
   el(panel,'h2',['Учётная запись','Мои сохранения','Активные сеансы'][i]);
   if(i===1&&p)row(1,'На этом устройстве',info(p),'Скачать копию',()=>{
     try{download()}catch{out.textContent='Сначала завершите бой или создайте героя.'}
   });
   if(i===1&&backup())row(1,'До восстановления',info(backup()),'Скачать резервную копию',()=>download(true));
   const note=el(panel,'p','Проверяем соединение…');
   try{
     const data=await api(i===1?'history':'devices');
     if(n!==stamp)return;
     const id=data.account;
     if(!id)throw Error();
     note.remove();
     const revoke=(target,label,desc)=>confirmAction(label,desc,async()=>{
       await api('revoke',{account:id,target});
       if(target==='current')disconnect();
     });
     if(i===0){
       row(0,data.email,linked(id)?pending(id)?'Есть неотправленные изменения':'Автосохранение подключено':'Облачное сохранение не подключено','Сохранения',()=>show(1));
       row(2,'Устройства · '+data.devices.length,'Сеансы в обеих играх','Управлять',()=>show(2));
       button(panel,'Выйти',()=>revoke('current','Выйти из игры','На этом устройстве останется локальное сохранение. Отправка в облако остановится.'),'warn');
     }else if(i===2){
       el(panel,'p','Каждый вход в игру создаёт отдельный сеанс.');
       for(const d of data.devices){
         const label=(d.device||'Браузер')+(d.current?' · Этот сеанс':'');
         const desc=(d.game==='psr'?'Первый среди равных':'Хрупкий мир')+' · '+date(d.createdAt);
         row(2,label,desc,d.current?'Выйти':'Завершить',()=>revoke(d.current?'current':d.id,'Завершить сеанс',label+' · '+desc+'. Локальная копия останется на устройстве.'));
       }
       if(data.devices.length>1)button(panel,'Завершить остальные сеансы',()=>revoke('others','Выйти на остальных устройствах','В обеих играх останется только текущий сеанс. Локальные копии сохранятся.'),'warn');
     }else{
       const last=data.history[0]?.revision||0;
       el(panel,'h2','Облако');
       if(!last)el(panel,'p','Здесь появится история сохранений этой игры.');
       const clash=conflict(id);
       if(clash?.remote){
         el(panel,'p','Версии различаются. Выберите, какой прогресс оставить.');
         row(1,'Этот герой',info(p),'Оставить местную',()=>confirmAction('Сохранить местную версию','В облаке появится новая версия.',()=>resolve('local',clash,p)));
         row(1,'На сервере',info(clash.remote.profile),'Оставить облачную',()=>confirmAction('Принять облачную версию','Игра перезапустится. Местная копия останется в резерве.',()=>resolve('remote',clash,p)));
       }else if(pending(id)){
         el(panel,'p','Есть неотправленный прогресс. Восстановление приостановлено до синхронизации.');
         button(panel,'Обновить историю',()=>show(1));
       }
       if(last&&!pending(id)){
         const latest=data.history[0];
         button(panel,'Продолжить из облака',()=>confirmAction('Загрузить героя и подключить синхронизацию',
           (latest.name||'Герой')+' · '+info(latest)+'. Игра перезапустится. Текущий прогресс останется в резервной копии на устройстве.',
           ()=>restore(id,last,p,true)),'primary');
       }
       if(p&&!linked(id))button(panel,'Подключить автосохранение',()=>confirmAction('Подключить автосохранение',last?'Локальный герой станет новой облачной версией. Предыдущая версия останется в истории.':'Прогресс героя будет отправляться в эту учётную запись.',()=>activate(id,last,p)),last?'':'primary');
       if(linked(id))button(panel,'Отключить автосохранение',()=>confirmAction('Отключить автосохранение','Новые изменения останутся только на устройстве.',disconnect));
       for(const v of data.history){
         row(1,(v.name||'Герой')+' · №'+v.revision+(last===v.revision?' · Последняя':''),date(v.savedAt)+' · '+info(v),
           pending(id)?null:'Загрузить',()=>confirmAction('Загрузить версию №'+v.revision,info(v)+'. Игра перезапустится. Текущий прогресс останется в резервной копии. Автосохранение нужно будет подключить заново.',()=>restore(id,v.revision,p)));
       }
     }
   }catch(e){
     if(n!==stamp)return;
     panel.append(note);
     note.textContent=e.message==='login'?'Гостевой режим. Для облачных сохранений и управления устройствами нужен вход.':'Облако недоступно. Локальный прогресс остаётся на устройстве.';
     if(e.message==='guest')note.textContent=i===2?'Управление устройствами появится после подключения входа по почте.':'Гостевой режим. Прогресс хранится в этом браузере. Вход по почте и облачные копии пока недоступны.';
     if(!demo&&e.message==='login'){
       if(i===0)loginForm();
       else button(panel,'Войти по почте',()=>show(0),'primary');
     }
     if(i!==1)button(panel,'Локальные сохранения',()=>show(1));
     button(panel,'Обновить',()=>show(i));
   }
 }
 function open(){if(!dialog.open)dialog.showModal();show(0)}
 $('#close').onclick=()=>{if(!busy)dialog.close()};
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 dialog.onclose=()=>stamp++;
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 if(!demo){
   window.addEventListener('wip-sync',e=>{
     if(dialog.open&&!busy&&tab===1&&!panel.querySelector('.actions')&&['conflict','saved'].includes(e.detail.state))show(1);
   });
   document.addEventListener('click',e=>{if(e.target.closest?.('#wip-account')){e.stopPropagation();open()}},true);
   if(!arena){
     const entry=document.querySelector('[data-mdo="m-legend"]');
     if(entry){const b=document.createElement('button');b.type='button';b.id='wip-account';b.textContent='Личный кабинет';entry.after(b)}
   }
 }
 return {open,dialog};
}
