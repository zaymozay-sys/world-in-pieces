// Real map walking at normal animation speed, no image quality changes.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch}=require('../tools/browser');
const url=process.env.WIP_URL||'file://'+path.join(__dirname,'..','index.html');
(async()=>{
 const b=await launch();
 try{
 const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const cdp=await ctx.newCDPSession(p);await cdp.send('Performance.enable');await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 await p.goto(url+'#dev-map-village');await p.waitForFunction(()=>typeof MapView!=='undefined'&&!!MapView.map);
 const snap=async()=>{await cdp.send('HeapProfiler.collectGarbage');return Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.filter(m=>['JSHeapUsedSize','Nodes','JSEventListeners'].includes(m.name)).map(m=>[m.name,m.value]));};
 const rows=[];
 for(let i=0;i<12;i++){
  const r=await p.evaluate(async i=>{
   const m=MapView.map,from=MapView.state.pos;
   const candidates=HexMap.area(m,from,6).filter(n=>n!==from&&HexMap.passable(m,n)&&MapView.known(n)&&!m.cells[n].building&&!m.spawns.some(s=>s.idx===n&&MapView.alive(s)));
   const routes=candidates.map(n=>({n,path:HexMap.findPath(m,from,n,MapView.known,j=>m.spawns.some(s=>s.idx===j&&MapView.alive(s)))})).filter(x=>x.path?.length>=3&&x.path.length<=8).sort((a,b)=>b.path.length-a.path.length||a.n-b.n);
   if(!routes.length)throw Error('no walkable route');
   const target=routes[i%routes.length],frames=[];let running=true,previous=performance.now();
   const frame=t=>{if(!running)return;frames.push(t-previous);previous=t;requestAnimationFrame(frame);};
   requestAnimationFrame(frame);
   const start=performance.now();
   try{await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('walk timeout')),25000);MapView.walkTo(target.n,()=>{clearTimeout(timer);resolve();});});}
   finally{running=false;}
   if(MapView.state.pos!==target.n)throw Error('wrong arrival');
   return {steps:target.path.length,elapsed:performance.now()-start,frames};
  },i);
  const sorted=r.frames.slice(1).sort((a,b)=>a-b);rows.push({steps:r.steps,elapsed:r.elapsed,frames:sorted.length,p95:sorted[Math.max(0,Math.ceil(sorted.length*.95)-1)]||0,over50:sorted.filter(x=>x>50).length});
  await p.waitForTimeout(500);
  if(i%3===2)console.log(JSON.stringify({kind:'walk-memory',at:i+1,...await snap()}));
 }
 console.log(JSON.stringify({kind:'walk-performance',routes:rows,errors}));assert.deepEqual(errors,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
