(()=>{
const d=document,r=d.documentElement,b=d.createElement('button');
b.type='button';
b.style.cssText='position:fixed;top:max(6px,env(safe-area-inset-top));right:max(8px,env(safe-area-inset-right));z-index:2147483647;width:auto;margin:0;padding:10px 13px;border:1px solid #ca9950;border-radius:8px;background:#2b2018;color:#ffdfa1;font:600 15px system-ui;cursor:pointer';
if(!d.getElementById('map-fullscreen')||location.pathname.endsWith('battle.html'))d.body.append(b);
const full=()=>d.fullscreenElement||d.webkitFullscreenElement;
const update=()=>b.textContent=full()?'↙ Свернуть':'⛶ Во весь экран';
update();
for(const ev of ['fullscreenchange','webkitfullscreenchange'])d.addEventListener(ev,update);
async function enter(manual){
 if(full())return;
 try{await (r.requestFullscreen||r.webkitRequestFullscreen).call(r)}
 catch{if(manual)alert('Если браузер не поддерживает полный экран, добавьте игру на домашний экран через меню браузера и откройте с иконки.')}
}
b.onclick=()=>full()?(d.exitFullscreen||d.webkitExitFullscreen).call(d):enter(true);
if(navigator.maxTouchPoints>0&&matchMedia('(pointer:coarse)').matches){
 r.style.minHeight='100dvh';
 enter(false);
 d.addEventListener('click',e=>{if(e.target!==b&&!e.target.closest('input,select,textarea,#map-fullscreen,#fullscreen,#m-fs'))enter(false)},{once:true,capture:true});
}
})();