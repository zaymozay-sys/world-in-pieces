// Real browser: directed solo Tide chooser, cancel, and paid cast.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch}=require('../tools/browser.js');
const url=process.env.WIP_URL||'file://'+path.join(__dirname,'..','index.html');
(async()=>{const b=await launch();try{
  for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
    const ctx=await b.newContext({viewport,locale:'ru-RU'}),p=await ctx.newPage(),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url+'#dev-fight-wolf-2-solo');
    await p.waitForFunction(()=>typeof fighters!=='undefined'&&fighters.left.soloPreparation===true&&typeof renderMagic==='function'&&typOf().some(t=>t>=0&&t<3));
    const initial=await p.evaluate(()=>{busy=false;over=false;stopAim();turnSide='left';fighters.left.magic=false;fighters.left.counts={sapphire:30,ruby:30,emerald:30,onyx:0};renderMagic();return {counts:{...fighters.left.counts},board:typOf(),options:Combat.tidePairs(typOf()).length};});
    const button=p.locator('#spellbar button.tide'),picker=p.locator('.tide-picker');
    await button.click();await picker.waitFor({state:'visible'});
    assert.equal(await picker.locator('[data-tide-from]').count(),initial.options);
    const rect=await picker.boundingBox();assert(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=viewport.width+1&&rect.y+rect.height<=viewport.height+1,JSON.stringify({rect,viewport}));
    assert(await picker.locator('button').evaluateAll(buttons=>buttons.every(b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})), 'Tide buttons must be topmost hit targets');
    await picker.locator('.tide-picker-cancel').click();await picker.waitFor({state:'detached'});
    assert.deepEqual(await p.evaluate(()=>({counts:{...fighters.left.counts},board:typOf()})),{counts:initial.counts,board:initial.board});
    await button.click();await picker.waitFor({state:'visible'});
    await picker.locator('[data-tide-from]').first().click();await picker.waitFor({state:'detached'});
    await p.waitForFunction(()=>Array.from(document.querySelectorAll('#log *')).some(e=>e.textContent.includes('Прилив')||e.textContent.includes('Tide')));
    assert.deepEqual(errors,[]);await ctx.close();console.log(`tide picker ${viewport.width}: OK`);
  }
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
