const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tools/browser.js');
const base = process.env.WIP_HERO_URL || 'file://' + path.join(__dirname,'..','hero.html');
(async()=>{
 const browser=await launch();
 try {
  for(const [width,height] of [[390,844],[1366,900]]) {
   const page=await browser.newPage({viewport:{width,height}});
   const errors=[]; page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'?demo=1');
   await page.waitForFunction(()=>document.querySelector('#name')?.textContent.includes('Альдар') || document.querySelector('#name')?.textContent.includes('Aldar'));
   await page.waitForFunction(()=>{const p=document.querySelector('#portrait');return p?.complete&&p.naturalWidth>0});
   assert.ok(await page.locator('#pathGrid').locator(':scope > *').count()>=10,'десять ступеней пути');
   assert.ok(await page.locator('#recordGrid').locator(':scope > *').count()>0,'личные рекорды');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'нет прокрутки всей страницы по горизонтали');
   assert.deepEqual(errors,[]);
   await page.close();
  }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
