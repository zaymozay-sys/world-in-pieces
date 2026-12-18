// Three short activation checks against the packaged build, not balance fights.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('../tools/browser');
const root=path.resolve(__dirname,'../dist'),mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
 const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
 if(!file.startsWith(root+path.sep)){res.writeHead(404);return res.end();}
 fs.readFile(file,(e,data)=>{if(e){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);});
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/index.html';
 let b;
 try{
  b=await launch();
  for(const mode of ['arena','challenge','duo']){
   const ctx=await b.newContext({viewport:{width:1280,height:844},locale:'ru-RU',reducedMotion:'reduce',serviceWorkers:'block'}),errors=[];
   try{
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url+'#dev-fight-wolf-1-solo');
    await p.waitForFunction(()=>typeof fighters!=='undefined'&&Profile.isSandbox()&&inBattle&&grid.flat().filter(Boolean).length>10);
    await p.evaluate(()=>stopTurnTimer());await p.waitForFunction(()=>!busy||over);
    await p.evaluate(mode=>{
     window.GEM_FAST=true;Profile.data.faction='human';Profile.data.xp=Hero.totalFor(51);Profile.data.testX10=false;
     Profile.data.petStay=mode!=='duo';
     if(Tutorial.active)Tutorial.finish(false);
     if(mode==='arena')MapView.startSpecial({id:'bandit',tier:6,arena:{...World.shadow(3,51,()=>.3),nick:'Тень'}});
     else if(mode==='challenge')MapView.startSpecial({id:'wolf',tier:3,challenge:{day:'2026-12-19',species:'wolf',tier:3,seed:12345}});
     else {
      Profile.data.wins=Math.max(10,Profile.data.wins||0);Profile.data.petChoice='home';Profile.data.homePet=null;
      MapView.startTraining('wolf',6,{lvl:51,dev:1});
     }
    },mode);
    await p.waitForFunction(()=>inBattle&&(!busy||over)&&grid.flat().filter(Boolean).length>10);
    const result=await p.evaluate(async mode=>{
     if(over)throw Error('Unexpected pre-activation end');
     setTurn('left');stopTurnTimer();fighters.left.charge=15;renderFactionButton();
     const tip=document.querySelector('main.game button.fac').title;
     await useFactionAbility();
     return {tip,charge:fighters.left.charge,vow:fighters.left.qaVow,shadow:!!fighters.right.shadowHero,challenge:isChallenge(),duo:Duo.on(),pet:!!Duo.pet,petFac:!!document.querySelector('.duo-pet button.fac')};
    },mode);
    assert.ok(result.tip.includes('Клятва возмездия'),result.tip);
    assert.equal(result.charge,0);assert.equal(result.vow.turns,5);
    if(mode==='arena')assert.equal(result.shadow,true);
    if(mode==='challenge'){assert.equal(result.challenge,true);assert.equal(result.vow.counterMult,1.611);}
    if(mode==='duo'){assert.equal(result.duo,true);assert.equal(result.pet,true);assert.equal(result.petFac,false);}
    assert.deepEqual(errors,[]);console.log('TACTICAL_RELEASE_MODE '+JSON.stringify({mode,...result}));
   }finally{await ctx.close();}
  }
 }finally{if(b)await b.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
