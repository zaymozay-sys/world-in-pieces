const {chromium}=require('playwright-core'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const game=process.argv[2],root=path.resolve(process.argv[3]),arena=game==='psr';
const domain=arena?'https://wiparena.ru':'https://wipgame.ru';
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
  const page=await browser.newPage({serviceWorkers:'block',locale:'ru-RU'});
  page.setDefaultTimeout(15000);
  let save=null,requests=0,offline=false;
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==domain)return route.abort();
    if(url.pathname==='/api/v1/save'){
      requests++;
      if(offline)return route.abort();
      if(req.method()==='GET')return route.fulfill({json:{account:'test',save}});
      const {expected,profile}=req.postDataJSON();
      assert.equal(expected,save?.revision??0);
      assert(!profile.battle&&!profile.activeBattle&&!profile.ticket);
      save={profile,revision:expected+1};
      return route.fulfill({json:{account:'test',revision:save.revision}});
    }
    const file=path.resolve(root,url.pathname.slice(1)||'index.html');
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
    return route.fulfill({path:file});
  });
  await page.goto(domain+'/');
  await page.waitForFunction(arena=>window.WipCloud&&(arena?window.PSRProgressStore:typeof Profile!=='undefined'),arena);
  const hero=await page.evaluate(arena=>{
    if(arena){
      PSRProgressStore.create({name:'Тест',gender:'m',faction:'elf'});
      return PSRProgressStore.read().id;
    }
    Profile.addCoins(5);return Profile.data.pid;
  },arena);
  assert(hero);assert.equal(requests,0);
  await page.evaluate(async hero=>{await WipCloud.bind('test',0,hero);await WipCloud.flush()},hero);
  assert.equal(save.revision,1);
  const prev=save.profile;
  await page.evaluate(async arena=>{
    if(arena){
      const t=PSRProgressStore.issue('monster',{id:'rat',level:1});
      window.testClaim=PSRProgressStore.claim(t);
      if(!testClaim)throw Error('no claim');
    }else{Profile.battleStart();Profile.addCoins(100);Profile.battleMoved()}
    await WipCloud.flush();
  },arena);
  assert.equal(save.revision,1);
  offline=true;
  await page.evaluate(async arena=>{
    if(arena){
      const {hero:h,ticket:t}=testClaim;
      if(!PSRProgressStore.award(h.id,h.xp,h.wins,10,Hero.totalFor(Hero.MAX_LEVEL),t.id))throw Error('award');
      PSRProgressStore.closeStockBattle(h.id,t.id);
      PSRProgressStore.setTitle(h.id,'');
    }else{Profile.battleEnd('win');Profile.spend(3);Profile.noteBrew(1)}
    await WipCloud.flush();
  },arena);
  assert.equal(save.revision,1);
  await page.reload();
  await page.waitForFunction(()=>window.WipCloud!==undefined);
  offline=false;
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await new Promise((resolve,reject)=>{
    const deadline=Date.now()+10000;
    function poll(){
      if(arena?save.profile.wins===prev.wins+1:save.profile.coins===prev.coins+97&&save.profile.brewMade===(prev.brewMade||0)+1)return resolve();
      if(Date.now()>deadline)return reject(Error('no progress, revision '+save.revision));
      setTimeout(poll,100);
    }poll();
  });
  await page.evaluate(()=>WipCloud.unlink());
  console.log(game,'guest / battle / offline / restart / sync OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
