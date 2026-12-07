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
  await p.goto(url+'#dev-map-village');
  await p.waitForFunction(()=>typeof Profile!=='undefined'&&typeof Medals!=='undefined'&&!!Profile.data);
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
    Profile.save();return rows;
  });
  assert.equal(rows.length,9);
  await p.evaluate(()=>{Profile.sandbox(false);if(!Profile.save())throw Error('Profile did not persist');history.replaceState(null,'',location.pathname+location.search);});
    await p.reload();
  await p.waitForFunction(()=>typeof Profile!=='undefined'&&typeof Medals!=='undefined');
  assert.equal(await p.evaluate(()=>Medals.GROUP_ORDER.filter(k=>Profile.data.medals.relics[k]&&Medals.groupDone(k,Profile.data.medals.earned)).length),9);
  assert.equal(await p.evaluate(()=>Profile.data.items.filter(e=>Medals.GROUP_ORDER.some(k=>e.id===Medals.relicId(k))).length),0);
  assert.deepEqual(errors,[]);
  console.log('Relics: 9 collections, one-time grant, duplicate prevention and reload OK',JSON.stringify(rows));
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
