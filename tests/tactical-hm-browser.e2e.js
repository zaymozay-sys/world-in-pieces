// Local sandbox, real HM training UI. No production or live battle mutations.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('../tools/browser'),Tactical=require('../js/tactical-qa.js');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
 try{const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,'.'+rel);
  if(!file.startsWith(root+path.sep)){res.writeHead(404);return res.end();}
  fs.readFile(file,(e,data)=>{if(e){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);});
 }catch(e){res.writeHead(400);res.end();}
});
(async()=>{
 const cfg={...Tactical.config,vowReduce:.6,vowCap:.2,vowCounterMult:2,vowCounterCap:.3,vowMulti:true,runePower:1,runeCap:.35,runeResonance:4};
 let v=Tactical.armVow(null,100,cfg);for(let i=0;i<5;i++)v=Tactical.guardVow(v,10,cfg).vow;assert.equal(v.bank,20);assert.equal(Tactical.strikeVow(v,10).bonus,30);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port+'/index.html';let b;
 try{
  b=await launch();fs.mkdirSync('test-results/tactical-hm',{recursive:true});
  for(const [faction,width,flag] of [['human',1280,true],['dwarf',390,true],['elf',390,true],['lizard',1280,true],['human',390,false]]){
   const ctx=await b.newContext({viewport:{width,height:844},locale:'ru-RU',reducedMotion:'reduce'});
   try{
    const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(base+(flag?'?qaTactical=1':'')+'#dev-fight-wolf-1-solo');
    await p.waitForFunction(()=>typeof fighters!=='undefined'&&Profile.isSandbox()&&inBattle&&turnSide==='left'&&!busy&&grid.flat().filter(Boolean).length>10);
    const old=await p.evaluate(async faction=>{
     window.GEM_FAST=true;stopTurnTimer();Profile.data.faction=faction;Profile.data.xp=Hero.totalFor(91);
     const f=fighters.left;f.charge=15;renderFactionButton();const tip=document.querySelector('button.fac').title;
     if(Tutorial.active)Tutorial.finish(false);
     MapView.startTraining('beaver',1);await whenIdle();
     return tip;
    },faction);
    assert.ok(!/Клятва возмездия|Резонанс рун|Лесной ветер/.test(old),'ordinary battle must use old skills');
    await p.waitForFunction(()=>fighters.right.monsterId==='beaver'&&!busy&&grid.flat().filter(Boolean).length>10);
    await p.evaluate(()=>{stopTurnTimer();setTurn('left');stopTurnTimer();fighters.left.charge=15;renderFactionButton();});
    const tip=await p.locator('button.fac').getAttribute('title');
    if(!flag){assert.ok(!tip.includes('Клятва возмездия'));assert.equal(await p.locator('.qa-tactical-controls').count(),0);continue;}
    if(faction==='human'){
     assert.ok(tip.includes('Клятва возмездия'));await p.evaluate(()=>useFactionAbility());assert.equal(await p.evaluate(()=>fighters.left.qaVow.phase),'guard');
     await p.evaluate(()=>{fighters.left.charge=15;renderFactionButton();});assert.equal(await p.locator('button.fac').isDisabled(),true);
    }else if(faction==='lizard'){
     await p.evaluate(()=>useFactionAbility());assert.equal(await p.evaluate(()=>fighters.right.poison.layers.length),1);
    }else{
     assert.ok(tip.includes(faction==='dwarf'?'Резонанс рун':'Лесной ветер'));
     const target=await p.evaluate(faction=>{
      const b=grid.flat().map((t,id)=>t?{id,type:t.ti,value:t.value}:null);
      if(faction==='dwarf')return {cells:b.flatMap((t,i)=>t?.type===3?[i]:[]).slice(0,2)};
      for(let i=0;i<30;i++)if(i%6!==5)for(const dir of [1,-1]){const a=TacticalQA.wind(b,i,dir);if(a&&Engine.bonusMap(a.map(t=>t?.type??-1)))return {cells:[i],dir};}
      return null;
     },faction);
     assert.ok(target&&target.cells.length);
     await p.evaluate(()=>useFactionAbility());
     for(const i of target.cells)await p.evaluate(i=>{const el=document.getElementById('board'),r=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent('pointerdown',{clientX:r.left+(i%6+.5)*r.width/6,clientY:r.top+(Math.floor(i/6)+.5)*r.height/6,bubbles:true,pointerType:'mouse'}));},i);
     assert.equal(await p.locator('.qa-picked').count(),faction==='elf'?4:target.cells.length);
     const selector='[data-qa-action="'+(faction==='dwarf'?'seal':target.dir===1?'cw':'ccw')+'"]';
     await p.locator(selector).evaluate(e=>e.click());
     await p.waitForFunction(()=>!busy&&fighters.left.qaUsed===true);
     assert.equal(await p.evaluate(()=>fighters.left.charge),0);
     if(faction==='dwarf')assert.equal(await p.locator('.qa-rune').count(),target.cells.length);
     else assert.equal(await p.evaluate(()=>turnSide),'left');
    }
    await p.evaluate(()=>stopTurnTimer());assert.deepEqual(errors,[]);await p.screenshot({path:'test-results/tactical-hm/'+faction+'-'+width+'.png',fullPage:true});
    console.log('TACTICAL_HM '+JSON.stringify({faction,width,tip,flag}));
   }finally{await ctx.close();}
  }
 }finally{if(b)await b.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
