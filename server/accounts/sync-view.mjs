// The game provides the panel slot and its validated, synchronous import function.
import {autosave} from './sync.mjs';
export function mountSync({slot,apply,game,...options}){
  if(typeof apply!=='function')throw Error('missing_import');
  const root=document.createElement('div');
  const shadow=root.attachShadow({mode:'open'});
  shadow.innerHTML=`<style>
    :host{display:block;color:#fff2d5;font:15px/1.45 system-ui;--accent:#f3cf89}
    button{font:inherit;cursor:pointer;min-height:44px;border:1px solid #a78454;border-radius:9px;
      padding:9px 14px;color:inherit;background:#192634}
    button:disabled{opacity:.65;cursor:default}
    button:focus-visible{outline:3px solid white;outline-offset:3px}
    dialog{box-sizing:border-box;width:min(94vw,540px);max-height:90dvh;overflow:auto;
      background:linear-gradient(145deg,#253945,#101724);color:inherit;border:1px solid #af9165;
      border-radius:16px;padding:clamp(14px,4vw,26px)}
    dialog::backdrop{background:#060b13cf}
    h2{font:normal 26px Georgia;color:var(--accent);margin:0}
    section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:12px}
    section button{text-align:left;background:#0c1725;overflow-wrap:anywhere}
    section button[aria-pressed=true]{border-color:var(--accent);background:#384651;box-shadow:inset 0 0 0 1px var(--accent)}
    strong,span{display:block}strong{color:var(--accent);margin-bottom:7px}
    footer{margin-top:14px;display:flex;flex-wrap:wrap;gap:10px}
    #accept{background:var(--accent);color:#1a2025}
  </style>
  <button id="status" aria-live="polite" disabled>Сохранения</button>
  <dialog aria-labelledby="title"><h2 id="title">Какую версию оставить?</h2>
  <p>Прогресс на устройстве и сервере различается. Выберите одну версию героя.</p>
  <section><button id="local"></button><button id="remote"></button></section>
  <p id="note" role="status"></p>
  <footer><button id="accept" disabled>Подтвердить</button><button id="later">Решить позже</button></footer></dialog>`;
  slot.append(root);
  const el=id=>shadow.getElementById(id),dialog=shadow.querySelector('dialog'),status=el('status');
  let shown,choice,busy=false;
  const labels={pending:'Сохраняем…',saved:'Сохранено на сервере',retry:'Нет связи · повторим автоматически',
    conflict:'Выбрать версию героя',login:'Войдите снова',blocked:'Синхронизация приостановлена',
    storage_error:'Не удалось записать на устройство',changed:'Версия изменилась',account_changed:'Аккаунт изменился'};
  function card(id,title,p){
    const b=el(id);b.replaceChildren();
    for(const [tag,value] of [['strong',title],['span',p.name||'Герой'],['span','Опыт · '+p.xp],['span','Победы · '+(p.wins??'—')]]){
      const node=document.createElement(tag);node.textContent=value;b.append(node);
    }
    b.setAttribute('aria-pressed','false');
    b.onclick=()=>{
      if(busy)return;
      choice=id;
      for(const key of ['local','remote'])el(key).setAttribute('aria-pressed',String(key===id));
      el('accept').disabled=false;
      el('note').textContent=id==='local'?'На сервере появится новая версия. Предыдущая останется в истории.':'Перед загрузкой сохраним местную копию на этом устройстве.';
    };
  }
  function onState(result){
    if(result.state==='empty')return;
    status.textContent=labels[result.state]||'Синхронизация приостановлена';
    status.disabled=true;
    if(result.state==='conflict'&&result.remote){
      const item=agent.pending();
      if(!item)return;
      shown={local:item.tail??item.profile,remote:result.remote};
      choice=null;el('accept').disabled=true;
      card('local','Это устройство',shown.local);card('remote','Сервер',shown.remote.profile);
      el('note').textContent='Пока вы выбираете, автосохранение приостановлено.';
      status.disabled=false;
    }
    options.onState?.(result);
  }
  const agent=autosave({...options,game,onState});
  status.onclick=()=>dialog.showModal();
  el('later').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  el('accept').onclick=async()=>{
    if(!choice||busy)return;
    busy=true;el('accept').disabled=el('later').disabled=true;
    try{
      const r=await agent.resolve(choice,shown,apply);
      if(r.state!=='conflict')dialog.close();
    }catch{
      el('note').textContent='Версия изменилась или недоступна. Обновите данные перед выбором.';
    }finally{busy=false;el('later').disabled=false}
  };
  return {capture:agent.capture,send:agent.send,stop(){agent.stop();dialog.close();root.remove()}};
}
