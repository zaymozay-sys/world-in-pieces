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
 const url='http://127.0.0.1:'+server.address().port+'/index.html';let b;
 try{
  b=await launch();fs.mkdirSync('test-results/tactical-hm-special',{recursive:true});
  for(const [faction,monster] of [['human','mushroom'],['elf','golem'],['dwarf','wisp'],['lizard','crab']]){
   const ctx=await b.newContext({viewport:{width:1280,height:844},locale:'ru-RU',reducedMotion:'reduce'}),errors=[];
   try{
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url+'?qaTactical=2#dev-fight-wolf-1-solo');
    await p.waitForFunction(()=>typeof fighters!=='undefined'&&Profile.isSandbox()&&inBattle&&grid.flat().filter(Boolean).length>10);
    await p.evaluate(()=>stopTurnTimer());await p.waitForFunction(()=>!busy||over);
    await p.evaluate(async ({faction,monster})=>{
     window.GEM_FAST=true;Profile.data.faction=faction;Profile.data.xp=Hero.totalFor(51);Profile.data.testX10=false;Profile.data.petStay=true;
     if(Tutorial.active)Tutorial.finish(false);
     BattleRand.seed(371216);MapView.startTraining(monster,6,{dev:1,lvl:51});await whenIdle();
    },{faction,monster});
    await p.waitForFunction(monster=>fighters.right.monsterId===monster&&(!busy||over)&&grid.flat().filter(Boolean).length>10,monster);
    const out=await p.evaluate(async faction=>{
     const H=fighters.left,E=fighters.right;
     stopTurnTimer();setTurn('left');stopTurnTimer();H.charge=15;
     for(const f of [H,E]){f.stats={...f.stats,block:0,ricochet:0,fury:0,venom:0,leech:0,cunning:0,defense:0};Object.assign(f,{buffs:[],shield:0,ward:0,mirrorReady:false,tripleNext:false,doubleNext:false,weaponPerk:null,magic:false,critExtra:0});}
     H.hp=H.max;E.hp=E.max;
     const check=(ok,why)=>{if(!ok)throw Error(why);};
     const pick=i=>{const el=document.getElementById('board'),r=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent('pointerdown',{clientX:r.left+(i%6+.5)*r.width/6,clientY:r.top+(Math.floor(i/6)+.5)*r.height/6,bubbles:true,pointerType:'mouse'}));};
     renderFactionButton();
     if(faction==='human'){
      check(E.ability==='clone','wrong creature');await useFactionAbility();check(H.qaVow?.phase==='guard','Vow missing');
      E.clone=Combat.makeClone(E);const saved=H.qaVow;
      H.qaVow=null;const before=H.hp;await cloneTurn();const baseline=before-H.hp;
      H.hp=before;H.qaVow=saved;await cloneTurn();
      const expected=Math.min(saved.cap,Math.floor(baseline*.6));
      check(baseline>0&&expected>0&&H.qaVow.bank===expected&&before-H.hp===baseline-expected,'clone Vow mismatch');
      // A full ward or guaranteed block is resolved before Vow, so no charge is consumed.
      const old=H.qaVow;H.ward=1000000;dealDamage('left',1,false);check(H.qaVow===old,'ward consumed Vow');H.ward=0;H.shield=1;dealDamage('left',1,false);check(H.qaVow===old,'block consumed Vow');
      const original=E.hp;dealDamage('right',1,false,true);check(E.hp===original,'covered original hit');
      return {cloneBaseline:baseline,absorbed:expected,ward:true,block:true,cover:true};
     }
     if(faction==='elf'){
      await useFactionAbility();check(aiming,'Wind aim missing');setLock(1,'left');pick(0);
      check(!document.querySelector('.qa-picked')&&H.charge===15,'locked square accepted');
      clearLocks('left');const tile=grid[0][0];veiled.add(tile);tile.el.classList.add('veiled');pick(0);
      check(!document.querySelector('.qa-picked')&&H.charge===15,'veiled square accepted');
      veiled.delete(tile);tile.el.classList.remove('veiled');pick(0);
      check(document.querySelectorAll('.qa-picked').length===4,'valid square rejected');
      stopAim();check(!document.querySelector('.qa-picked')&&H.charge===15&&!aiming,'cancel consumed charge');
      return {locked:true,veiled:true,cancel:true};
     }
     if(faction==='dwarf'){
      check(E.ability==='wisp','wrong creature');
      for(const t of grid.flat())t?.el.remove();
      grid=Array.from({length:6},()=>Array(6).fill(null));
      for(let i=0;i<3;i++)grid[5][i]=createTile({type:'onyx',ti:3,value:i===1?3:1},5,i);
      await useFactionAbility();pick(30);pick(31);
      document.querySelector('[data-qa-action="seal"]').click();check(H.charge===0,'rune cast failed');
      const marks=grid.flat().filter(t=>t?.qaRune);check(marks.length===2,'missing marks');
      const allowed=marks[1].qaRune.amount;
      E.max=Math.max(E.max,10000);E.hp=E.max;
      H.counts.onyx=0;const before=E.hp;turnStats={stones:0,dmg:0,bonus:1};await resolveBoard('left');
      check(!grid.flat().some(t=>t?.qaRune)&&H.qaRuneBonus===undefined,'stale rune');
      // Only x3 obsidian counts; the x1 rune is consumed without resonance.
      check(H.counts.onyx===3,'wisp allowed x1 stone');
      const enhanced=before-E.hp;
      for(const t of grid.flat())t?.el.remove();
      grid=Array.from({length:6},()=>Array(6).fill(null));
      for(let i=0;i<3;i++)grid[5][i]=createTile({type:'onyx',ti:3,value:i===1?3:1},5,i);
      E.hp=E.max;H.counts.onyx=0;turnStats={stones:0,dmg:0,bonus:1};await resolveBoard('left');
      const ordinary=E.max-E.hp;
      check(enhanced-ordinary===allowed&&allowed>0,'blocked rune incorrectly resonated');
      return {wisp:true,allowedRune:allowed,ordinary,enhanced,cleared:true};
     }
     E.ward=1000000;await useFactionAbility();const poison=E.poison;check(poison?.layers?.length===1,'poison missing');
     const before=E.hp,ward=E.ward,dmg=Combat.tickPoison(poison);dealDamage('right',dmg,true,false);
     check(E.hp===before-dmg&&E.ward===ward,'poison blocked by ward');
     return {poison:dmg,wardBypassed:true};
    },faction);
    assert.deepEqual(errors,[]);await p.screenshot({path:'test-results/tactical-hm-special/'+faction+'.png',fullPage:true});
    console.log('TACTICAL_HM_SPECIAL '+JSON.stringify({faction,monster,...out}));
   }catch(e){console.error('SPECIAL_FAILURE',JSON.stringify({faction,monster,errors}));throw e;}finally{await ctx.close();}
  }
 }finally{if(b)await b.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
