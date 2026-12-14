// Actual Profile integration: every collection gives exactly one relic.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch}=require('../tools/browser');
const url=process.env.WIP_URL||'file://'+path.join(__dirname,'..','index.html');
(async()=>{
 const b=await launch();
 try{
  const p=await b.newPage({locale:'ru-RU'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  // A private ordinary profile, not DevJump: no delayed sandbox activation or hash changes.
  await p.addInitScript(version=>{
    const key='gem-match-profile-v2', marker='wip-relic-fixture';
    localStorage.setItem('wip-sync-off','1');
    if(!sessionStorage.getItem(marker)){
      sessionStorage.setItem(marker,'1');
      const now=new Date(), day=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
      localStorage.setItem(key,JSON.stringify({name:'Relic QA',faction:'dwarf',gender:'m',wins:10,xp:0,tutorial:{done:true,rewarded:true},seenVersion:version,streak:{last:day,claimed:day,run:1,best:1,total:1,pos:1}}));
    }
    try{
      const raw=JSON.parse(localStorage.getItem(key));
      window.__relicBoot=raw?{flags:raw.medals?.relics||{},earned:(raw.medals?.earned||[]).map(m=>m.id).sort()}:null;
    }catch(e){window.__relicBoot={error:String(e)};}
  },require('../package.json').version);
  await p.goto(url);
  await p.waitForFunction(()=>typeof Profile!=='undefined'&&typeof Medals!=='undefined'&&typeof MapView!=='undefined'&&!!MapView.map&&Profile.data.faction==='dwarf'&&Profile.data.tutorial?.done&&!Profile.isSandbox()&&!Tutorial.active);
  const rows=await p.evaluate(()=>{
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const d=Profile.data;
    d.xp=Hero.totalFor(100);
    d.medals={earned:[],relics:{},shotV2:true,styleV3:true,careerV2:true};
    const rows=[];
    for(const group of Medals.GROUP_ORDER){
      const ids=Medals.GROUPS[group].ids(),rid=Medals.relicId(group);
      const count=()=>d.items.filter(e=>e.id===rid).length;
      check(count()===0,group+' unexpected relic');
      for(const id of ids.slice(0,-1)){
        check(Profile.grantMedal(id,10),group+' '+id);
        check(!Profile.grantMedal(id,10),'duplicate '+id);
      }
      check(!Medals.groupDone(group,d.medals.earned),group+' premature completion');
      check(count()===0,group+' premature relic');
      check(Profile.grantMedal(ids.at(-1),10),group+' final');
      check(Medals.groupDone(group,d.medals.earned),group+' incomplete');
      check(count()===1&&d.medals.relics[group]===true,group+' missing relic');
      check(!Profile.grantMedal(ids.at(-1),10),group+' duplicate final');
      check(count()===1,group+' duplicate relic');
      const item=d.items.find(e=>e.id===rid);
      check(Gear.item(item).tier===10,group+' wrong tier');
      Profile.removeItem(item.uid);
      check(count()===0,group+' deletion fixture');
      rows.push({group,medals:ids.length});
    }
    // A new legitimate medal must not regenerate any removed relic.
    const extra=Medals.masterMedalId('craft',Medals.MASTER.craft.ms[0]);
    check(Profile.grantMedal(extra,10),'extra medal');
    for(const group of Medals.GROUP_ORDER)check(!d.items.some(e=>e.id===Medals.relicId(group)),group+' regenerated');
    check(Profile.save(),'real profile must save');return rows;
  });
  assert.equal(rows.length,9);
  const saved=await p.evaluate(()=>{
    const raw=JSON.parse(localStorage.getItem('gem-match-profile-v2'));
    return {flags:raw.medals?.relics||{},earned:(raw.medals?.earned||[]).map(m=>m.id).sort(),relics:raw.items.filter(e=>Medals.GROUP_ORDER.some(k=>e.id===Medals.relicId(k))).length};
  });
  assert.equal(Object.values(saved.flags).filter(Boolean).length,9,'all nine flags on disk before reload');
  assert.equal(saved.relics,0,'deleted relics absent on disk');
  await p.reload();
  await p.waitForFunction(()=>typeof Profile!=='undefined'&&typeof Medals!=='undefined'&&typeof MapView!=='undefined'&&!!MapView.map);
  const loaded=await p.evaluate(()=>({
    boot:window.__relicBoot,flags:Profile.data.medals?.relics||{},earned:Profile.data.medals.earned.map(m=>m.id).sort(),
    completed:Medals.GROUP_ORDER.filter(k=>Medals.groupDone(k,Profile.data.medals.earned)).length,
    relics:Profile.data.items.filter(e=>Medals.GROUP_ORDER.some(k=>e.id===Medals.relicId(k))).length,
    sandbox:Profile.isSandbox(),fixes:Profile.saveFixes,storageOk:Profile.storageOk,stale:Profile.stale
  }));
  console.log('RELIC_RELOAD_DIAGNOSTIC '+JSON.stringify({before:saved,after:loaded}));
  assert.deepEqual(loaded.boot,{flags:saved.flags,earned:saved.earned},'browser storage survives navigation');
  assert.deepEqual(loaded.flags,saved.flags,'all one-time relic flags persist');
  assert.deepEqual(loaded.earned,saved.earned,'all earned medals persist');
  assert.equal(loaded.completed,9);
  assert.equal(loaded.relics,0);
  assert.equal(loaded.sandbox,false);
  assert.equal(loaded.storageOk,true);
  assert.equal(loaded.stale,false);
  assert.deepEqual(errors,[]);
  console.log('Relics: 9 collections, one-time grant, duplicate prevention and reload OK',JSON.stringify(rows));
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
