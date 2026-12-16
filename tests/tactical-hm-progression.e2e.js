// Full solo client flow, sandbox profile and opt-in mode 2 only.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('../tools/browser');
const root=path.resolve(__dirname,'..'),mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
 try{const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,'.'+rel);
  if(!file.startsWith(root+path.sep)){res.writeHead(404);return res.end();}
  fs.readFile(file,(e,data)=>{if(e){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);});
 }catch(e){res.writeHead(400);res.end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let b;
 try{
  b=await launch();
  for(const [faction,level,progress] of [['human',1,true],['human',91,true],['dwarf',21,true],['elf',41,true],['elf',51,true],['elf',1,false]]){
   const ctx=await b.newContext({viewport:{width:390,height:844},locale:'ru-RU',reducedMotion:'reduce'}),errors=[];
   try{
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    await p.goto('http://127.0.0.1:'+server.address().port+'/index.html?qaTactical=1'+(progress?'&qaProgress=1':'')+'#dev-fight-wolf-1-solo');
    await p.waitForFunction(()=>typeof fighters!=='undefined'&&Profile.isSandbox()&&inBattle&&grid.flat().filter(Boolean).length>10);
    await p.evaluate(()=>stopTurnTimer());await p.waitForFunction(()=>!busy||over);
    await p.evaluate(async ({faction,level})=>{
     window.GEM_FAST=true;Profile.data.faction=faction;Profile.data.xp=Hero.totalFor(level);Profile.data.testX10=false;Profile.data.petStay=true;
     if(Tutorial.active)Tutorial.finish(false);
     MapView.startTraining('beaver',1);await whenIdle();
    },{faction,level});
    await p.waitForFunction(()=>fighters.right.monsterId==='beaver'&&!busy&&grid.flat().filter(Boolean).length>10);
    const out=await p.evaluate(()=>{setTurn('left');stopTurnTimer();fighters.left.charge=15;renderFactionButton();return {level:Profile.level(),tip:document.querySelector('button.fac').title,config:TacticalQA.progression(Profile.level(),new URLSearchParams(location.search).get('qaProgress')==='1')};});
    assert.equal(out.level,level);
    if(faction==='human'){assert.ok(out.tip.includes(level===1?'×1,5':'×2'));await p.evaluate(()=>useFactionAbility());assert.equal(await p.evaluate(()=>fighters.left.qaVow.counterMult),out.config.vowCounterMult);}
    if(faction==='dwarf')assert.ok(out.tip.includes('322,2%')||out.tip.includes('322.2%'),out.tip);
    if(faction==='elf')assert.ok(out.tip.includes(progress&&level<51?'5+':'4+'),out.tip);
    assert.deepEqual(errors,[]);console.log('TACTICAL_HM_PROGRESS_UI '+JSON.stringify({faction,level,progress,tip:out.tip}));
   }finally{await ctx.close();}
  }
 }finally{if(b)await b.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
