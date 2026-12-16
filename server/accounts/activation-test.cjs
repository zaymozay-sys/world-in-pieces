const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
if(!process.env.GITHUB_ACTIONS)throw Error('CI only');
const age=()=>execFileSync('sudo',['-u','wip_auth','psql','-X','-d','wip_auth','-c',"UPDATE identity_v1.challenges SET created_at=created_at-interval '65 seconds' WHERE email='player@example.invalid'"]);
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server']});
 try{
  let common, lastLoginAt=0;
  for(const arena of [false,true]){
    const domain=arena?'https://wiparena.ru':'https://wipgame.ru';
    let hero, expected;
    for(const mobile of [false,true]){
      // Nginx shares a 10 requests/minute login bucket across both hosts.
      // Each login consumes two requests; pace the CI browser sessions without bypassing production protection.
      if(lastLoginAt)await new Promise(resolve=>setTimeout(resolve,Math.max(0,lastLoginAt+12500-Date.now())));
      age();
      const page=await browser.newPage({ignoreHTTPSErrors:true,locale:'ru-RU',viewport:mobile?{width:360,height:780}:{width:1280,height:800}});
      page.setDefaultTimeout(15000);
      page.on('pageerror',e=>console.log(e.message.slice(0,140)));
      page.on('response',r=>{if(r.url().includes('/api/v1/'))console.log(r.status(),r.url())});
      await page.goto(domain);
      await page.waitForFunction(a=>window.WipCloud&&(a?window.PSRProgressStore:typeof Profile!=='undefined'),arena);
      if(arena){
        if(!mobile)await page.evaluate(()=>PSRProgressStore.create({name:'Тест',gender:'m',faction:'elf'}));
        await page.locator('#psr-nav-settings').evaluate(b=>b.click());
      }else await page.evaluate(()=>Profile.addCoins(5));
      await page.locator('#wip-account').evaluate(b=>b.click());
      const panel=page.locator('#wip-cabinet dialog');
      const click=name=>panel.getByRole('button',{name,exact:true}).click();
      await panel.locator('input').fill('player@example.invalid');
      const [requested]=await Promise.all([page.waitForResponse(r=>r.url()===domain+'/api/v1/request'&&r.request().method()==='POST'),click('Получить код')]);
      assert.equal(requested.status(),202,'request code HTTP status');
      await panel.locator('input[autocomplete="one-time-code"]').waitFor();
      const code=execFileSync('sudo',['cat','/run/wip-ci-mail/last'],{encoding:'utf8'});
      await panel.locator('input').fill(code);
      const [verified]=await Promise.all([page.waitForResponse(r=>r.url()===domain+'/api/v1/verify'&&r.request().method()==='POST'),click('Войти')]);
      assert.equal(verified.status(),200,'verify code HTTP status');
      lastLoginAt=Date.now();
      await panel.getByText('player@example.invalid',{exact:true}).waitFor();
      const cloud=async()=>await (await page.request.get(domain+'/api/v1/save')).json();
      const initial=await cloud();
      assert(initial.account);if(!common)common=initial.account;assert.equal(common,initial.account);
      await panel.locator('nav').getByText('Сохранения').click();
      if(!mobile){
        assert.equal(initial.save,null);
        hero=await page.evaluate(a=>a?PSRProgressStore.read().id:Profile.data.pid,arena);
        assert(hero);
        await click('Подключить автосохранение');await click('Подтвердить');
        await panel.getByText('Отключить автосохранение').waitFor();
        await page.evaluate(()=>WipCloud.flush());
        const v=(await cloud()).save;
        assert(v?.revision);
        await page.evaluate(a=>{
          if(a){
            const issued=PSRProgressStore.issue('monster',{id:'rat',level:1});
            const claim=PSRProgressStore.claim(issued);
            if(!claim)throw Error('test battle claim');
            const {hero:h,ticket:t}=claim;
            if(!PSRProgressStore.award(h.id,h.xp,h.wins,10,Hero.totalFor(Hero.MAX_LEVEL),t.id))throw Error('test battle award');
            PSRProgressStore.closeStockBattle(h.id,t.id);
            PSRProgressStore.setTitle(h.id,'');
          }else{
            Profile.addCoins(4);
            Profile.noteBrew(2);
            Profile.addConsumable('potion',2);
          }
        },arena);
        const until=Date.now()+10000;
        let latest;
        do{
          await page.evaluate(()=>WipCloud.flush());
          latest=(await cloud()).save;
          if(latest.revision>v.revision && (arena?latest.profile.wins===v.profile.wins+1:latest.profile.coins===v.profile.coins+4&&latest.profile.brewMade===(v.profile.brewMade||0)+2))break;
          await new Promise(r=>setTimeout(r,200));
        }while(Date.now()<until);
        assert(latest.revision>v.revision,'progress produced a new cloud revision');
        if(arena)assert.equal(latest.profile.wins,v.profile.wins+1);
        else{
          assert.equal(latest.profile.coins,v.profile.coins+4);
          assert.equal(latest.profile.brewMade,(v.profile.brewMade||0)+2);
        }
        expected=latest;
      }else{
        assert(initial.save?.revision);
        assert.equal(initial.save.revision,expected.revision,'second browser received latest revision');
        assert.deepEqual(initial.save.profile,expected.profile,'second browser sees exactly the uploaded snapshot');
        await click('Продолжить из облака');
        await Promise.all([page.waitForEvent('load'),click('Подтвердить')]);
        assert.equal(await page.evaluate(a=>a?PSRProgressStore.read()?.id:Profile.data.pid,arena),hero);
        const local=await page.evaluate(a=>a?PSRProgressStore.read():JSON.parse(Profile.exportSave()),arena);
        // Compare durable gameplay fields; import may refresh timestamps and transient UI state.
        const keys=arena?['id','name','faction','gender','xp','wins','items','equipment','inventory','stock','coins']:['pid','faction','xp','wins','coins','items','loadout','resources','brewMade','consumables'];
        for(const key of keys)if(Object.hasOwn(expected.profile,key))assert.deepEqual(local[key],expected.profile[key],'restored '+key);
        assert.equal((await cloud()).account,common);
      }
      await page.close();
    }
    console.log(domain,'one-time code / cloud / second browser OK');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
