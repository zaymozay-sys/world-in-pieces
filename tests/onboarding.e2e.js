/* Реальный первый вход: восемь вариантов героя, урок, доступность, первый ориентир и сохранение. */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { launch } = require('../tools/browser.js');
const URL = process.env.WIP_URL || pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
(async () => {
  const browser = await launch();
  try {
    const lesson=await browser.newContext({viewport:{width:1280,height:800},locale:'ru-RU'});
    try {
      const p=await lesson.newPage();
      await p.goto(URL);
      await p.locator('[data-coach="next"]').click({timeout:25000});
      await p.locator('.coach-cell').first().waitFor({state:'visible',timeout:25000});
      await p.locator('.coach-cell').nth(0).click();
      await p.locator('.coach-cell').nth(1).click();
      await p.waitForFunction(()=>document.querySelector('.coach-name small')?.textContent.trim().startsWith('3 /'),null,{timeout:30000});
      const skip=p.locator('[data-coach="skip"]');
      await skip.click(); await skip.click();
      await p.locator('[data-pick-faction="dwarf"]').waitFor({state:'visible',timeout:15000});
      assert.equal(await p.evaluate(()=>document.body.classList.contains('mode-map')),true);
      console.log('OK: первый учебный ход и безопасный пропуск учебного боя');
    } finally { await lesson.close(); }
    for (const faction of ['human','dwarf','elf','lizard']) for (const gender of ['m','f']) {
      const mobile = gender === 'f', ctx = await browser.newContext({
        viewport: mobile ? {width:390,height:844} : {width:1280,height:800},
        hasTouch: mobile, locale: 'ru-RU'
      });
      try {
        await ctx.addInitScript(() => localStorage.setItem('wip-lang','ru'));
        const p = await ctx.newPage(), errors=[];
        p.on('pageerror',e=>errors.push(e.message));
        await p.goto(URL);
        const skip=p.locator('[data-coach="skip"]');
        await skip.waitFor({state:'visible',timeout:25000});
        await skip.click();
        assert.equal(await skip.getAttribute('data-armed'),'1');
        await skip.click();
        await p.locator('[data-pick-faction="'+faction+'"]').click({timeout:20000});
        const start=p.locator('[data-act="start"]'), name=p.locator('[data-nick]');
        assert.equal(await start.isEnabled(),false);
        await p.locator('button.primary[data-gender="'+gender+'"]').click();
        assert.match(await p.locator('.start-why').textContent(),/Введите ник героя/);
        await name.fill('Путник-'+faction+'-'+gender);
        assert.equal(await start.isEnabled(),true);
        assert.equal(await p.locator('.start-why.ok').count(),1);
        await name.fill('   ');
        assert.equal(await start.isEnabled(),false);
        assert.equal(await p.locator('.start-why.ok').count(),0);
        await name.fill('Путник-'+faction+'-'+gender);
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
        await start.click();
        await p.waitForFunction(()=>document.body.classList.contains('mode-map') && !Screens.isOpen && !!Profile.data.faction);
        const data=await p.evaluate(()=>({faction:Profile.data.faction,gender:Profile.data.gender,name:Profile.data.name,wins:Profile.data.wins||0}));
        assert.deepEqual(data,{faction,gender,name:'Путник-'+faction+'-'+gender,wins:0});
        assert.equal(await p.evaluate(()=>document.body.classList.contains('no-hint')),false);
        assert.match(await p.locator('#goal-strip').textContent(),/ближайшее слабое существо/);
        await p.reload();
        await p.waitForFunction(()=>typeof Profile!=='undefined' && Profile.data.faction && !document.getElementById('splash'));
        assert.equal(await p.evaluate(()=>Profile.data.gender),gender);
        assert.equal(await p.evaluate(()=>Profile.data.name),data.name);
        assert.deepEqual(errors,[]);
        console.log('OK: первый вход '+faction+'-'+gender+' ('+(mobile?'390':'1280')+' px)');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
