const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP wiparena.ru 127.0.0.1, MAP wipgame.ru 127.0.0.1']});
 try{
  for(const arena of [false,true]){
   const site=arena?'wiparena.ru':'wipgame.ru';
   const p=await browser.newPage({serviceWorkers:'block',viewport:{width:320,height:568},locale:'ru-RU'});
   p.setDefaultTimeout(15000);
   p.on('pageerror',e=>console.log(e.message));
   await p.goto('http://'+site+':8910/');
   if(arena){
    await p.waitForSelector('#psr-nav-settings',{state:'attached'});
    await p.evaluate(()=>PSRProgressStore.create({name:'Тест',gender:'m',faction:'elf'}));
    await p.locator('#psr-nav-settings').evaluate(b=>b.click());
   }else await p.evaluate(()=>Profile.addCoins(10));
   await p.locator('#wip-account').evaluate(b=>b.click());
   const panel=p.locator('#wip-cabinet dialog');
   await panel.getByText(/Гостевой режим/).waitFor();
   assert.equal(await panel.locator('input').count(),0);
   await panel.locator('nav').getByText('Сохранения').click();
   const [file]=await Promise.all([p.waitForEvent('download'),panel.getByText('Скачать копию').click()]);
   assert(file.suggestedFilename().endsWith('.json'));
   console.log(site,'guest / download OK');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
