// Baseline browser performance: local load, layout, repeated screens and long tasks.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch}=require('../tools/browser');
const url=process.env.WIP_URL||'file://'+path.join(__dirname,'..','index.html');
const mode=process.argv[2]||'phone';
const phone=mode==='phone';
(async()=>{
 const b=await launch();
 try{
 const ctx=await b.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:800},isMobile:phone,hasTouch:phone,deviceScaleFactor:1});
 const p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const cdp=await ctx.newCDPSession(p);
 await cdp.send('Performance.enable');
 if(phone)await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 await p.addInitScript(()=>{
  window.__perfLong=[];
  if(PerformanceObserver.supportedEntryTypes.includes('longtask'))new PerformanceObserver(l=>window.__perfLong.push(...l.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true});
 });
 await p.goto(url+'#dev-map-village',{waitUntil:'load'});
 await p.waitForFunction(()=>typeof MapView!=='undefined'&&!!MapView.map&&typeof Screens!=='undefined');
 const snapshot=async()=>{
  await cdp.send('HeapProfiler.collectGarbage');
  const m=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  return {heapMB:m.JSHeapUsedSize/1048576,nodes:m.Nodes,listeners:m.JSEventListeners,layout:m.LayoutCount,style:m.RecalcStyleCount,taskSeconds:m.TaskDuration};
 };
 const initial=await p.evaluate(()=>{
  const nav=performance.getEntriesByType('navigation')[0],resources=performance.getEntriesByType('resource');
  return {domReady:nav.domContentLoadedEventEnd,loaded:nav.loadEventEnd,resources:resources.length,longTasks:[...window.__perfLong],encodedBytes:resources.reduce((s,e)=>s+(e.encodedBodySize||0),0),images:document.images.length};
 });
 const before=await snapshot(),screens=['shop','forge','alchemist','best','valor','library','tavern','village','arena','questJournal'];
 const timings={};
 for(let cycle=0;cycle<5;cycle++){
  for(const name of screens){
   const t=await p.evaluate(async name=>{
    const start=performance.now();
    Screens.open(name);
    if(Screens.screen!==name)throw Error('Wrong screen '+name);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const elapsed=performance.now()-start;
    Screens.close();
    await new Promise(r=>requestAnimationFrame(r));
    return elapsed;
   },name);
   (timings[name]||=[]).push(t);
  }
  console.log(JSON.stringify({kind:'perf-cycle',mode,cycle,...await snapshot()}));
 }
 const shopSections=await p.evaluate(()=>{
  const rows=[];
  for(const tab of ['buy','sell']){
   Screens.open('shop');
   const t=document.querySelector('[data-tab="'+tab+'"]');
   if(t&&!t.classList.contains('on'))t.click();
   for(const id of ['gear','cons','resources']){
    const btn=document.querySelector('[data-shop-section="'+id+'"]');
    if(!btn)throw Error('missing shop section '+id);
    btn.click();
    const section=document.querySelector('.shop-'+id);
    if(!section||section.hidden||!section.textContent.trim())throw Error('empty active shop section '+id);
    const hidden=[...document.querySelectorAll('.shop-section[hidden]')];
    if(hidden.some(e=>e.querySelector('[data-buy-cat],[data-buy-cons],[data-buy-res],[data-sell-item],[data-sell-cons],[data-sell-res]')))throw Error('inactive shop cards still built');
    rows.push({tab,id,images:section.querySelectorAll('img,svg image').length,nodes:section.querySelectorAll('*').length});
   }
   Screens.close();
  }
  return rows;
 });
 console.log(JSON.stringify({kind:'shop-sections',mode,rows:shopSections}));
 const arenaCases=await p.evaluate(()=>{
  const d=Profile.data, original={faction:d.faction,gender:d.gender,arena:JSON.parse(JSON.stringify(d.arena||{}))},rows=[];
  try{
   d.faction=null;Screens.open('arena');
   if(document.querySelector('[data-arena="fight"]'))throw Error('unselected hero can start arena');
   Screens.close();rows.push('unselected faction locked');
   for(const faction of Factions.ORDER)for(const gender of ['m','f']){
    d.faction=faction;d.gender=gender;d.arena=World.freshArena();
    Screens.open('arena');Screens.close();
    d.arena.next={faction:'invalid-old-faction',gender:'m',level:1,ai:30,nick:'Old'};
    Screens.open('arena');
    if(!Factions.ORDER.includes(d.arena.next.faction))throw Error('invalid opponent not repaired');
    for(const side of ['hero','opponent'])if(!document.querySelector('.arena-fighter[data-side="'+side+'"] .arena-fig svg'))throw Error('missing portrait '+side);
    Screens.close();rows.push(faction+'-'+gender);
   }
   return rows;
  }finally{if(Screens.isOpen)Screens.close();Object.assign(d,original);}
 });
 console.log(JSON.stringify({kind:'arena-portrait-regression',mode,arenaCases}));
 const after=await snapshot();
 const longTasks=await p.evaluate(()=>window.__perfLong);
 const p95=a=>a.slice().sort((a,b)=>a-b)[Math.max(0,Math.ceil(a.length*.95)-1)]||0;
 const result={kind:'perf-baseline',mode,cpuRate:phone?4:1,initial,before,after,screenTimings:Object.fromEntries(Object.entries(timings).map(([k,a])=>[k,{median:a.slice().sort((a,b)=>a-b)[2],max:Math.max(...a)}])),longTasks:{count:longTasks.length,p95:p95(longTasks),max:Math.max(0,...longTasks)},errors};
 console.log(JSON.stringify(result));assert.deepEqual(errors,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
