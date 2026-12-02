const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tools/browser.js');
const base = process.env.WIP_HERO_URL || 'file://' + path.join(__dirname,'..','hero.html');
(async()=>{
 const browser=await launch();
 try {
  for(const [width,height] of [[320,568],[390,844],[844,390],[1366,900]]) {
   const page=await browser.newPage({viewport:{width,height}});
   const errors=[]; page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'?demo=1');
   await page.waitForFunction(()=>document.querySelector('#name')?.textContent.includes('Альдар') || document.querySelector('#name')?.textContent.includes('Aldar'));
   await page.waitForFunction(()=>{const p=document.querySelector('#portrait');return p?.complete&&p.naturalWidth>0});
   assert.ok(await page.locator('#pathGrid').locator(':scope > *').count()>=10,'десять ступеней пути');
   assert.ok(await page.locator('#recordGrid').locator(':scope > *').count()>0,'личные рекорды');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'нет прокрутки всей страницы по горизонтали');
   // Полная экипировка: отдельная ссылка с десятью вещами и разной длиной подписей.
   const fixture={v:2,name:'Проверка экипировки',faction:'Люди',kind:'human-m',level:42,gear:Array.from({length:10},(_,i)=>[i%2?'crown-gloves':'crown-sword',i%2?'Очень длинное название латных перчаток рыцаря':'Меч',0,i%2?'Обычный · Оранжевый':'Редкий · Красный','#e5483f'])};
   await page.goto(base+'#'+Buffer.from(JSON.stringify(fixture)).toString('base64url'));
   await page.locator('#gearToggle').click();
   await page.locator('#gearMore').waitFor({state:'visible'});
   for(const selector of ['#gear','#gearMore']){
    const rows=await page.locator(selector).evaluate(e=>{
      const cols=getComputedStyle(e).gridTemplateColumns.split(/\s+/).filter(x=>parseFloat(x)>0).length;
      const tiles=[...e.querySelectorAll('.tile-visual')].map(x=>x.getBoundingClientRect().top);
      return Array.from({length:Math.ceil(tiles.length/cols)},(_,i)=>tiles.slice(i*cols,(i+1)*cols));
    });
    for(const row of rows)assert.ok(Math.max(...row)-Math.min(...row)<=1,'изображения экипировки на одной верхней линии: '+JSON.stringify(row));
   }
   assert.equal(await page.locator('#gearMore .tile').count(),5);
   fixture.medals=Array.from({length:12},(_,i)=>[i%2?'Очень длинное название редкой награды за победу над стражем':'Медаль','ui/medal-arena',i%3?'Короткая отметка':'Длинная отметка награды за множество побед','#e5483f']);
   fixture.totalMedals=12;
   await page.goto(base+'?demo=0#'+Buffer.from(JSON.stringify(fixture)).toString('base64url'));
   await page.locator('#moreMedals').click();
   const medalRows=await page.locator('#medals').evaluate(e=>{
      const cols=getComputedStyle(e).gridTemplateColumns.split(/\s+/).filter(x=>parseFloat(x)>0).length;
      const tops=[...e.querySelectorAll('.tile-visual')].map(x=>x.getBoundingClientRect().top);
      return Array.from({length:Math.ceil(tops.length/cols)},(_,i)=>tops.slice(i*cols,(i+1)*cols));
   });
   assert.equal(await page.locator('#medals .tile').count(),12);
   for(const row of medalRows)assert.ok(Math.max(...row)-Math.min(...row)<=1,'медали выровнены по верху: '+JSON.stringify(row));
   await page.goto(base+'?demo=1&kind=dwarf-m');
   await page.waitForFunction(()=>document.querySelector('#portrait')?.complete&&document.querySelector('#portrait').naturalWidth>0);
   assert.ok((await page.locator('#portrait').getAttribute('src')).includes('legend-dwarf-m-v2.webp'));
   assert.equal(await page.locator('#returnMap').getAttribute('href'),'index.html');
   assert.ok((await page.locator('#recordGrid').textContent()).includes('Самая быстрая победа'));
   if(width===1366 && /^https?:/.test(base)){
     await page.locator('#socialImage').click();
     await page.waitForFunction(()=>document.querySelector('#socialPreview').naturalWidth===1080&&document.querySelector('#socialPreview').naturalHeight===1080);
     await page.locator('#socialStory').click();
     await page.waitForFunction(()=>document.querySelector('#socialPreview').naturalWidth===1080&&document.querySelector('#socialPreview').naturalHeight===1920);
     await page.locator('#socialClose').click();
   }
   // Демонстрация из промо: реальная Легенда, а не статический макет.
   for(const lang of ['ru','en']){
     await page.goto(base+'?demo=1&promo=1&lang='+lang);
     await page.waitForFunction(()=>document.querySelector('#level')?.textContent.includes('62'));
     assert.equal(await page.locator('html').getAttribute('lang'),lang);
     assert.equal(await page.locator('#name').textContent(),lang==='ru'?'Альдар':'Aldar');
     for(const id of ['returnMap','returnMapBottom']){
       assert.equal(await page.locator('#'+id).getAttribute('href'),'https://zaymozay-sys.github.io/world-in-pieces-promo/#promo-'+lang+'-legend');
       assert.equal(await page.locator('#'+id).getAttribute('target'),'_top');
     }
     assert.ok(await page.locator('#recordGrid .record-card').count()>0);
     await page.locator('#gear .tile').first().click();
     await page.locator('#detailDialog').waitFor({state:'visible'});
     await page.locator('#detailClose').click();
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   }
   // Изолированная проверка старой ссылки: продакшен промо тестируется в отдельном репозитории.
   const official='https://zaymozay-sys.github.io/world-in-pieces-promo/';
   await page.route(official+'**',r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Promo</title>'}));
   const destination=official+'?source=legacy#promo-en-legend';
   await page.goto(new URL('promo.html?source=legacy#promo-en-legend',base).href);
   await page.waitForURL(destination);
   assert.equal(page.url(),destination);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
