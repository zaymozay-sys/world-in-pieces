const {chromium}=require('playwright-core'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const game=process.argv[2],root=path.resolve(process.argv[3]),arena=game==='psr';
const domain=arena?'https://wiparena.ru':'https://wipgame.ru';
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
  const page=await browser.newPage({serviceWorkers:'block',locale:'ru-RU'});
  page.setDefaultTimeout(15000);
  let save=null,requests=0,offline=false;
  let guest=false;
  let devices=[{game,current:true,device:'Windows',createdAt:Date.now()},{game,id:'second',device:'Android',createdAt:Date.now()}];
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==domain)return route.abort();
    const reply=data=>route.fulfill({json:{account:'test',...data}});
    if(url.pathname==='/api/v1/request')return route.fulfill({status:202,json:{challenge:'test'}});
    if(url.pathname==='/api/v1/verify'){
      const {challenge,code}=req.postDataJSON();
      guest=challenge!=='test'||code!=='012345';
      return route.fulfill({status:guest?400:200,json:guest?{error:'invalid_code'}:{verified:true}});
    }
    if(guest&&url.pathname==='/api/v1/devices')return route.fulfill({status:401,json:{error:'unauthorized'}});
    if(url.pathname==='/api/v1/devices')return reply({devices,email:'hero@example.invalid'});
    if(url.pathname==='/api/v1/revoke'){
      assert.equal(req.postDataJSON().target,'second');devices=devices.slice(0,1);return reply({revoked:1});
    }
    if(url.pathname==='/api/v1/history')return reply({history:[{...save.profile,revision:save.revision,savedAt:Date.now()}]});
    if(url.pathname==='/api/v1/history/'+save?.revision)return reply({save});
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
  if(arena)await page.locator('#psr-nav-settings').evaluate(b=>b.click());
  await page.locator('#wip-account').evaluate(b=>b.click());
  const modal=page.locator('#wip-cabinet dialog');
  const click=label=>modal.getByRole('button',{name:label,exact:true}).click();
  await modal.getByText('hero@example.invalid').waitFor();
  for(const [width,height] of [[320,568],[390,844],[844,390],[1280,800]]){
    await page.setViewportSize({width,height});
    for(const name of ['Устройства','Сохранения','Профиль']){
      await modal.locator('nav').getByText(name,{exact:true}).click();
      await modal.locator('.row').first().waitFor();
      assert(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.offsetWidth<=innerWidth&&d.offsetHeight<=innerHeight),name+' '+width);
    }
  }
  await click('Устройства');await click('Завершить');await click('Отмена');
  assert.equal(devices.length,2);
  await click('Завершить');await click('Подтвердить');
  await modal.getByText('Готово').waitFor();assert.equal(devices.length,1);
  await page.evaluate(()=>WipCloud.flush());
  await modal.locator('nav').getByText('Сохранения').click();
  await modal.getByText('Облако',{exact:true}).waitFor();
  console.log(await modal.innerText());
  console.log(await page.evaluate(()=>JSON.stringify(WipCloud.conflict()?.remote?.revision)));
  await click('Загрузить');await click('Отмена');
  await click('Загрузить');
  await Promise.all([page.waitForEvent('load'),click('Подтвердить')]);
  assert.equal(await page.evaluate(arena=>arena?PSRProgressStore.read().id:Profile.data.pid,arena),hero);
  if(arena)await page.locator('#psr-nav-settings').evaluate(b=>b.click());
  guest=true;
  await page.setViewportSize({width:320,height:568});
  await page.locator('#wip-account').evaluate(b=>b.click());
  await modal.locator('input').fill('hero@example.invalid');
  await click('Получить код');
  await modal.locator('input[autocomplete="one-time-code"]').fill('111111');
  await click('Войти');
  await modal.getByText(/Код неверен/).waitFor();
  await modal.locator('input').fill('012345');
  await click('Войти');
  await modal.getByText('hero@example.invalid',{exact:true}).waitFor();
  await click('Закрыть');
  if(arena){
    const links=await page.evaluate(async()=>{
      const captured=[];
      Object.defineProperty(navigator,'share',{configurable:true,value:async data=>captured.push(data.url)});
      const invite=document.querySelector('#psr-invite');
      await invite.onclick();
      Object.defineProperty(navigator,'share',{value:null});
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>captured.push(url)}});
      await invite.onclick();
      return captured;
    });
    assert.deepEqual(links,[domain+'/about',domain+'/about']);
  }
  console.log(game,'login / wrong code / mobile OK');
  console.log(game,'cabinet / viewports / devices / restore OK');
  await page.evaluate(()=>WipCloud.unlink());
  console.log(game,'guest / battle / offline / restart / sync OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
