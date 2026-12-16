// HM 2.9.8 predates native save callbacks. Observe only this game's persisted record.
let observed=store.getItem(key);
function changed(){
  if(!agent)return;
  try{
    const next=store.getItem(key);
    if(next===observed)return;
    observed=next;
    if(next)capture(game,JSON.parse(next));
  }catch{notify({state:'storage_error'})}
}
setInterval(changed,1000);
window.addEventListener('pagehide',changed,true);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){changed();agent?.send()}
});
