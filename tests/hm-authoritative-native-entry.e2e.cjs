'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();const root=path.resolve(__dirname,'..');
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
   await ctx.route('https://hm-qa.example.test/**',async route=>{
    const u=new URL(route.request().url()),file=path.resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:'not found'});
    return route.fulfill({path:file});
   });
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('https://hm-qa.example.test/index.html');
   await page.waitForFunction(()=>typeof Screens!=='undefined'&&typeof Profile!=='undefined'&&typeof Factions!=='undefined');
   await page.evaluate(()=>{Profile.data.faction=Factions.ORDER[0];Screens.open('arena');});
   await page.waitForSelector('[data-arena=fight]');
   assert.equal(await page.locator('[data-qa-arena]').count(),0);
   // Simulate operator opting in on an isolated build, not a URL or save flag.
   await page.evaluate(()=>{window.HM_QA_ARENA_ENABLED=true;Screens.open('arena');});
   const link=page.locator('[data-qa-arena] a');await link.waitFor();
   assert.equal(await link.getAttribute('href'),'/qa/lobby');assert.equal(await link.getAttribute('target'),'_blank');
   assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
   assert.ok(await page.locator('[data-arena=fight]').isVisible());
   await page.evaluate(()=>{window.HM_QA_ARENA_ENABLED=false;Screens.open('arena');});
   assert.equal(await page.locator('[data-qa-arena]').count(),0);
   assert.deepEqual(errors,[]);await ctx.close();
  }
  console.log('HM_NATIVE_ENTRY_QA '+JSON.stringify({disabledByDefault:true,operatorOptIn:true,sameOrigin:true,noCredentials:true,soloPreserved:true,desktop:true,mobile:true}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
