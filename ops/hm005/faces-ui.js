(()=>{
 'use strict';
 if(typeof window==='undefined'||window.HMFaces)return;
 const keys=['sun','moon','sea','fire','winter-f','winter-m'];
 const slot=k=>keys.indexOf(k),valid=k=>slot(k)>=0;
 const sheet='/online/collection349.webp';
 function svg(k,map=false){
  if(!valid(k))return '';
  const i=slot(k),winter=i>3;
  const pos=map?'x="-30" y="-47" width="60" height="60"':'width="100%" height="100%"';
  return `<svg ${pos} viewBox="${i%2*100} ${winter?0:Math.floor(i/2)*100} 100 100" overflow="hidden" aria-hidden="true"><image href="${winter?'/online/knights349.webp':sheet}" width="200" height="${winter?100:200}" preserveAspectRatio="none"/></svg>`;
 }
 function decorate(img,k){
  const icon=document.createElement('span');
  icon.className=img.className;
  icon.style.cssText=img.style.cssText+';display:inline-block;width:44px;height:44px;vertical-align:middle';
  icon.innerHTML=svg(k);
  img.replaceWith(icon);
 }
 function badge(row,k){
  if(!valid(k))return;
  const img=document.createElement('img');row.prepend(img);decorate(img,k);
 }
 const gift=typeof location!=='undefined'&&location.hash.match(/^#gift=([a-f0-9]{64})$/)?.[1];
 function mount(anchor,api){
  if(document.getElementById('face-closet'))return;
  const add=(p,tag,label)=>{const n=document.createElement(tag);if(label)n.textContent=label;p.append(n);return n};
  const box=document.createElement('details');box.id='face-closet';anchor.after(box);
  add(box,'summary','Образы героев');
  const info=add(box,'p');info.setAttribute('role','status');
  const panel=add(box,'div');
  let busy=false,loaded=false,claimed=false;
  function button(parent,label,act){
   const b=add(parent,'button',label);b.type='button';b.style.cssText='min-height:44px;white-space:normal;max-width:100%';b.onclick=act;return b;
  }
  async function run(cmd){
   if(busy)return;
   busy=true;info.textContent='Загрузка…';
   try{
    const d=await api.social('faces',cmd);
    if(!box.isConnected)return;
    loaded=true;
    if(cmd.op==='claim'){claimed=true;history.replaceState(null,'',location.pathname)}
    panel.replaceChildren();
    info.textContent='Пробные искры для образов · '+d.points;
    if(gift&&!claimed){
     add(panel,'p','Получить подарок для текущего героя?');
     button(panel,'Принять подарок',()=>run({op:'claim',token:gift}));
    }
    const grid=add(panel,'div');
    grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(136px,100%),1fr));gap:8px';
    for(const item of d.catalog){
     const tile=add(grid,'article');
     tile.style.cssText='padding:8px;text-align:center;border:1px solid #876438;border-radius:12px;background:linear-gradient(#39291b,#191310);color:#ffe1a2';
     const preview=add(tile,'div');preview.style.cssText='height:104px';preview.innerHTML=svg(item.sku);
     add(tile,'div',item.name).style.minHeight='3em';
     const worn=d.chosen===item.sku,owned=d.owned.includes(item.sku);
     const b=button(tile,worn?'Снять':owned?'Надеть':item.price+' искр',()=>{
      if(owned)return run({op:'wear',sku:worn?null:item.sku});
      if(confirm('Получить «'+item.name+'» за '+item.price+' пробных искр?'))run({op:'buy',sku:item.sku});
     });
     b.disabled=!owned&&d.points<item.price;
    }
    add(panel,'p','Образ меняет только внешность. Пробные искры выдаёт администратор. Снимите образ, чтобы вернуть свой портрет.');
   }catch{info.textContent='Действие не выполнено. Проверьте доступность подарка и баланс.'}
   finally{busy=false}
  }
  box.ontoggle=()=>{if(box.open&&!loaded)run({op:'list'})};
  if(gift)box.open=true;
 }
 window.HMFaces={mount,badge,decorate,slot,valid,svg,sheet};
})();
