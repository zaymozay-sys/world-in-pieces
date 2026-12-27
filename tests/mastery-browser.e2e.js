// Real browser faction actions; sandboxed profile, mobile/desktop, Russian/English.
const assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('../tools/browser');
const http=require('node:http'),fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
 try{const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,'.'+rel);
  if(!file.startsWith(root+path.sep)){res.writeHead(404);return res.end();}
  fs.readFile(file,(e,data)=>{if(e){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);});
 }catch(e){res.writeHead(400);res.end();}
});
(async()=>{
 const b=await launch();
 try{
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  for(const [faction,width,locale] of [['human',390,'ru-RU'],['dwarf',1280,'en-US'],['elf',390,'en-US'],['lizard',1280,'ru-RU']]){
   const ctx=await b.newContext({viewport:{width,height:844},locale});
   try{
    const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(90000);
    await p.goto('http://127.0.0.1:'+server.address().port+'/index.html?qaTactical=0#dev-fight-wolf-1-solo');
    await p.waitForFunction(()=>typeof fighters!=='undefined'&&Profile.isSandbox()&&inBattle&&turnSide==='left'&&!busy&&grid.flat().filter(Boolean).length>10);
    const r=await p.evaluate(async faction=>{
     window.GEM_FAST=true;stopTurnTimer();Profile.data.faction=faction;Profile.data.xp=Hero.totalFor(91);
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
 }finally{server.close();await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
