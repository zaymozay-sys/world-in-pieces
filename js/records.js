/* Личные рекорды героя. Только завершённые обычные PvE-бои; старые рекорды не выдумываются. */
const PersonalRecords = (() => {
  const KEYS = ['hit','damage','fastest','streak','xp','blocks','enemy'];
  const n = x => typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(1e9, Math.floor(x))) : 0;
  const str = (x,max=100) => typeof x === 'string' ? x.slice(0,max) : '';
  function clean(raw) {
    const out = { tracked:n(raw && raw.tracked), current:n(raw && raw.current), best:{} };
    for (const k of KEYS) {
      const r = raw && raw.best && raw.best[k];
      if (!r || !n(r.value)) continue;
      out.best[k] = {value:n(r.value), foe:str(r.foe), level:Math.min(100,n(r.level)), at:nDate(r.at)};
      if (str(r.foeId)) out.best[k].foeId = str(r.foeId);
    }
    out.current = Math.min(out.current, out.tracked, out.best.streak ? out.best.streak.value : 0);
    return out;
  }
  const nDate = x => typeof x === 'number' && Number.isFinite(x) && x>0 && x<=8640000000000000 ? Math.floor(x) : 0;
  function record(data, info) {
    if (!data || !info || !['win','loss'].includes(info.result)) return [];
    const r = data.records = clean(data.records), updates=[];
    r.tracked = n(r.tracked+1);
    const win=info.result==='win', foe=str(info.foe), level=Math.min(100,n(info.level)), at=nDate(info.at)||Date.now();
    const best=(key,value,min=false)=>{
      value=n(value); if (!value) return;
      const old=r.best[key];
      if (!old || (min ? value<old.value : value>old.value)) {r.best[key]={value,foe,level,at};if(str(info.foeId))r.best[key].foeId=str(info.foeId);updates.push(key);}
    };
    best('hit',info.hit); best('damage',info.damage); best('blocks',info.blocks);
    if(win){r.current=n(r.current+1);best('streak',r.current);best('fastest',info.turns,true);best('xp',info.xp);best('enemy',level);}
    else r.current=0;
    return updates;
  }
  function breakStreak(data) { if (!data || !data.records) return; data.records=clean(data.records);data.records.current=0; }
  // Компактный снимок: история существ и подземелья берётся из достоверных старых счётчиков.
  function summary(data, nameFor = id=>id, recordName = (id, name) => name) {
    data=data||{};const r=clean(data.records), rows=[];
    for(const k of KEYS){const v=r.best[k];if(v)rows.push([k,v.value,str(recordName(v.foeId, v.foe)),v.level,v.at]);}
    let species='', wins=0, maxTier=0, tierSpecies='';
    for(const [id,b] of Object.entries(data.bestiary||{})){if(!b||typeof b!=='object')continue;
      if(n(b.wins)>wins){wins=n(b.wins);species=id;}
      for(const [t,count] of Object.entries(b.byTier||{})){const tier=Number(t);if(Number.isInteger(tier)&&tier>=1&&tier<=10&&n(count)>0&&tier>maxTier){maxTier=tier;tierSpecies=id;}}
    }
    if(wins)rows.push(['species',wins,str(nameFor(species)),0,0]);
    if(maxTier)rows.push(['tier',maxTier,str(nameFor(tierSpecies)),0,0]);
    if(data.tower&&n(data.tower.best)>1)rows.push(['floor',n(data.tower.best),'',0,0]);
    return {tracked:r.tracked,current:r.current,rows};
  }
  return {clean,record,breakStreak,summary};
})();
if(typeof module!=='undefined')module.exports=PersonalRecords;
