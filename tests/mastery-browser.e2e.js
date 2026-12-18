// Real browser faction actions; sandboxed profile, mobile/desktop, Russian/English.
const assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('../tools/browser');
// Use a real loopback HTTP origin; file:// storage and navigation vary between browser builds.
const http=require('node:http'),fs=require('node:fs');
const root=path.resolve(__dirname,'..');
async function serve(){
 const server=http.createServer((req,res)=>{
  try{
   const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
   if(!file.startsWith(root+path.sep)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
   const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.json':'application/json','.woff2':'font/woff2','.wasm':'application/wasm'};
   res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
   fs.createReadStream(file).pipe(res);
  }catch(e){res.writeHead(404);res.end();}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 return server;
}
(async()=>{
 const server=process.env.WIP_URL?null:await serve();
 let b;
 try{
  const base=process.env.WIP_URL||'http://127.0.0.1:'+server.address().port+'/index.html';
  b=await launch();
  for(const [faction,width,locale] of [['human',390,'ru-RU'],['dwarf',1280,'en-US'],['elf',390,'en-US'],['lizard',1280,'ru-RU']]){
   const ctx=await b.newContext({viewport:{width,height:844},locale});
   try{
    const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(base+'#dev-fight-wolf-1-solo');
    try{
     await p.waitForFunction(()=>typeof fighters!=='undefined'&&Profile.isSandbox()&&inBattle&&turnSide==='left'&&!busy&&grid.flat().filter(Boolean).length>10);
    }catch(e){
     const state=await p.evaluate(()=>({url:location.href,ready:document.readyState,profile:typeof Profile!=='undefined',sandbox:typeof Profile!=='undefined'&&Profile.isSandbox(),battle:typeof inBattle!=='undefined'&&inBattle,side:typeof turnSide!=='undefined'?turnSide:null,busy:typeof busy!=='undefined'?busy:null,tiles:typeof grid!=='undefined'?grid.flat().filter(Boolean).length:null}));
     console.error('MASTERY_START_DIAGNOSTIC',JSON.stringify({faction,width,locale,state,errors}));throw e;
    }
    const r=await p.evaluate(async faction=>{
     window.GEM_FAST=true;stopTurnTimer();
     // Verify real DOM and turn-start integration, not only Engine.restrictionRepair.
     const boardBefore=typOf().slice(),valuesBefore=valOf().slice(),tiles=grid.flat();
     const verifyVisible=(side,hidden)=>{
       const visible=tiles.map((tile,i)=>hidden.has(tile)?-1:boardBefore[i]);
       const legal=Engine.legalMoves(visible).some(({a,b})=>!(locks.forSide===side&&(locks.cols.has(a%N)||locks.cols.has(b%N))));
       if(!legal)throw Error(side+' no visible legal exchange after repair');
       if(JSON.stringify(typOf())!==JSON.stringify(boardBefore)||JSON.stringify(valOf())!==JSON.stringify(valuesBefore))throw Error(side+' repair changed gems');
       if(tiles.some(tile=>tile&&tile.el.classList.contains('veiled')!==hidden.has(tile)))throw Error(side+' fog DOM mismatch');
       if(hidden.size===0)throw Error(side+' fog unnecessarily removed');
     };
     // Saturated synthetic restrictions stress the fallback when every move is locked.
     clearLocks();clearVeils();
     for(const tile of tiles.filter(Boolean)){veiled.add(tile);tile.el.classList.add('veiled');}
     locks={cols:new Set(Array.from({length:N},(_,i)=>i)),forSide:'left'};renderLocks();
     startTurnTimer();stopTurnTimer();
     verifyVisible('left',veiled);
     if(locks.cols.size!==0||boardEl.querySelectorAll('.lock-col').length!==0)throw Error('lock overlay not cleared');
     clearVeils();
     for(const tile of tiles.filter(Boolean)){foeVeiled.add(tile);tile.el.classList.add('veiled');}
     protectRestrictedTurn('right');verifyVisible('right',foeVeiled);clearLocks();
     Profile.data.faction=faction;Profile.data.xp=Hero.totalFor(91);
     const f=fighters.left;f.charge=Factions.CHARGE;f.buffs=[];renderFactionButton();
     const tip=document.querySelector('button.fac').title,before=typOf().slice();
     BattleRand.seed(20261215);
     if(faction==='elf'){
       const i=before.findIndex(t=>t>=0);await useFactionAbility();await castGrowth({r:Math.floor(i/N),c:i%N});
     }else await useFactionAbility();
     BattleRand.unseed();stopTurnTimer();
     if(faction==='elf'){f.charge=15;renderFactionButton();if(!f.masteryGrowthUsed||!document.querySelector('button.fac').disabled)throw Error('growth gate not enforced');const before=typOf().join(',');await useFactionAbility();if(aiming||typOf().join(',')!==before)throw Error('repeat growth allowed');setTurn('right');setTurn('left');stopTurnTimer();if(f.masteryGrowthUsed||document.querySelector('button.fac').disabled)throw Error('gate not reset after opponent turn');}
     const out={tip,charge:f.charge,buffs:JSON.parse(JSON.stringify(f.buffs)),board:typOf(),values:valOf(),width:document.documentElement.scrollWidth,viewport:innerWidth};
     if(faction==='human'){Combat.finishAction(f,true);out.extraTurns=f.buffs.find(b=>b.kind==='banner').turns;}
     if(faction==='lizard')out.ticks=[Combat.tickPoison(fighters.right.poison),Combat.tickPoison(fighters.right.poison)];
     return out;
    },faction);
    assert(r.tip&&r.tip.length>10);assert(r.width<=r.viewport+1,'horizontal overflow');assert(r.charge>=0&&r.charge<=15);
    if(faction==='human'){assert.equal(r.buffs[0].pct,59);assert.equal(r.extraTurns,3);assert.equal(r.charge,0);}
    if(faction==='dwarf'){assert.equal(r.charge,0);assert(r.values.filter((v,i)=>v===5&&r.board[i]===3).length>=3);}
    if(faction==='lizard'){assert(r.ticks[0]>r.ticks[1]&&r.ticks[1]>0);assert.equal(r.charge,0);}
    assert.deepEqual(errors,[]);console.log('MASTERY_BROWSER '+JSON.stringify({faction,width,locale,tip:r.tip,charge:r.charge}));
   }finally{await ctx.close();}
  }
 }finally{if(b)await b.close();if(server)await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
