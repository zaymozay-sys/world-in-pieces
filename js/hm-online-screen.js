(()=>{
const d=document,r=d.documentElement,b=d.createElement('button');
b.type='button';
b.style.cssText='position:fixed;top:max(6px,env(safe-area-inset-top));right:max(8px,env(safe-area-inset-right));z-index:2147483647;width:auto;margin:0;padding:10px 13px;border:1px solid #ca9950;border-radius:8px;background:#2b2018;color:#ffdfa1;font:600 15px system-ui;cursor:pointer';
if(!d.getElementById('fullscreen')&&!d.getElementById('map-fullscreen'))d.body.append(b);
b.setAttribute('aria-label','Во весь экран');
const full=()=>d.fullscreenElement||d.webkitFullscreenElement;
const update=()=>{b.textContent=full()?'↙ Свернуть':'⛶ Во весь экран';b.setAttribute('aria-label',full()?'Выйти из полноэкранного режима':'Во весь экран');};
update();
for(const ev of ['fullscreenchange','webkitfullscreenchange'])d.addEventListener(ev,update);
async function enter(manual){
 if(full())return;
 try{await (r.requestFullscreen||r.webkitRequestFullscreen).call(r);return !!full()}
 catch{if(manual)alert('Если браузер не поддерживает полный экран, добавьте игру на домашний экран через меню браузера и откройте с иконки.')}
}
b.onclick=()=>full()?(d.exitFullscreen||d.webkitExitFullscreen).call(d):enter(true);
if(navigator.maxTouchPoints>0&&matchMedia('(pointer:coarse)').matches){
 r.style.minHeight='100dvh';
 enter(false);
 const firstTap=async e=>{
  if(e.target===b||e.target.closest?.('input,select,textarea,label,#map-fullscreen,#fullscreen,#m-fs'))return;
  if(full()||await enter(false))d.removeEventListener('click',firstTap,true);
 };
 d.addEventListener('click',firstTap,true);
 b.addEventListener('click',()=>d.removeEventListener('click',firstTap,true));
}
})();