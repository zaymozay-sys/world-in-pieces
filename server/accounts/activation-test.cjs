const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
if(!process.env.GITHUB_ACTIONS)throw Error('CI only');
const age=()=>execFileSync('sudo',['-u','wip_auth','psql','-X','-d','wip_auth','-c',"UPDATE identity_v1.challenges SET created_at=created_at-interval '65 seconds' WHERE email='player@example.invalid'"]);
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server']});
 try{
  let common;
  for(const arena of [false,true]){
    const domain=arena?'https://wiparena.ru':'https://wipgame.ru';
    let hero;
    for(const mobile of [false,true]){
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
      await click('Получить код');
      await panel.locator('input[autocomplete="one-time-code"]').waitFor();
      const code=execFileSync('sudo',['cat','/run/wip-ci-mail/last'],{encoding:'utf8'});
      await panel.locator('input').fill(code);
      await click('Войти');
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
        await page.evaluate(a=>a?PSRProgressStore.setTitle(PSRProgressStore.read().id,''):Profile.addCoins(4),arena);
        if(!arena){
          const until=Date.now()+7000;
          while((await cloud()).save.revision===v.revision&&Date.now()<until)await new Promise(r=>setTimeout(r,200));
          assert.equal((await cloud()).save.profile.coins,v.profile.coins+4);
        }
      }else{
        assert(initial.save?.revision);
        await click('Продолжить из облака');
        await Promise.all([page.waitForEvent('load'),click('Подтвердить')]);
        assert.equal(await page.evaluate(a=>a?PSRProgressStore.read()?.id:Profile.data.pid,arena),hero);
        assert.equal((await cloud()).account,common);
      }
      await page.close();
    }
    console.log(domain,'one-time code / cloud / second browser OK');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
