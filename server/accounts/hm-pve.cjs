'use strict';
const {randomUUID,randomInt}=require('node:crypto');
const {nativeGear:G,nativeHero:H,nativeFactions:F,assembleCard,coreConfig}=require('../../tools/hm-authoritative-card.cjs');
const {battleProfile}=require('./hm-hero-model.cjs');
const B=require('../../js/bestiary.js'),Q=require('../../js/quests.js');
const rules=require('../../tools/hm-authoritative-battle.cjs').createBattleRules({...coreConfig(),monstersEnabled:true,spellsEnabled:true});
const fail=()=>{throw Error('invalid-action')};
const options=p=>B.unlockedSpecies(p.wins).filter(id=>B.ORDER.indexOf(id)<10);
function info(p){
 const b=p.pve;
 if(b)return {enemy:B.MONSTERS[b.id].name,hp:b.state.fighters.left.hp,foe:b.state.fighters.right.hp,board:b.state.board,lock:b.state.lockCol,moves:rules.legalMoves(b.state).map(({a,b})=>a+':'+b)};
 return {monsters:options(p).map(id=>({id,name:B.MONSTERS[id].name})),quests:Q.LIST.filter(q=>!p.quests[q.id]&&(p.accepted[q.id]||Q.canAccept(p,q.id))).map(q=>({id:q.id,title:q.title,goal:q.goal,count:q.need(p)||0,reward:q.rewardText,action:Q.canClaim(p,q.id)?'claim':p.accepted[q.id]?null:'accept'})),last:p.lastHunt};
}
function act(p,{kind,value}){
 const card=battleProfile(p),level=card.level,tier=H.tierFor(level);
 if(kind==='accept'||kind==='claim'){
  if(p.pve)fail();
  const q=Q.LIST.find(q=>q.id===value);
  if(!q)fail();
  if(kind==='accept'){if(!Q.canAccept(p,value))fail();p.accepted[value]=true;return}
  if(!Q.canClaim(p,value))fail();
  const r=q.reward;
  if(r.key)p.chestKey=true;
  if(r.keyRuby)(p.xkeys??={}).ruby=true;
  if(r.diary)p.diary=true;
  p.coins+=r.coins||0;
  if(r.item)p.items.push({...G.makeEntry(r.item,1),uid:randomUUID()});
  for(const [id,n] of Object.entries(r.cons||{})){
   const potion=id==="potion"||id==="elixir",bag=potion?p.elixirs.bag:p.backpack;const key=potion?require("../../tools/hm-authoritative-card.cjs").nativeElixirs.key(id==="potion"?"health":"power",tier):G.COLORED.includes(id)?G.tierKey(id,tier):id;
   bag[key]=(bag[key]||0)+n;
  }
  p.quests[value]=true;return;
 }
 if(kind==='hunt'){
  if(p.pve||!options(p).includes(value))fail();
  const m=B.MONSTERS[value],s=B.scaledAt(value,level,1,level);
  const left=assembleCard(card),right={name:m.name,max:s.hp,hp:s.hp,stats:s.stats,dmg:s.dmg,ability:m.ability||null,monsterId:value,lvl:level,tier,level:s.ai};
  p.pve={id:value,state:rules.createBattle({left,right,seed:randomInt(1,2147483647)})};
 }else{
  if(!p.pve)fail();
  if(kind==='retreat'&&value==='yes'){delete p.pve;p.lastHunt='Вы отступили.';return}
  const s=p.pve.state;
  if(kind!=='move'||!rules.legalMoves(s).some(m=>m.a+':'+m.b===value))fail();
  const [a,b]=value.split(':').map(Number);
  const r=rules.swap(s,{side:'left',a,b,revision:s.revision});
  if(!r.ok)fail();
  p.pve.state=r.state;
 }
 const fight=p.pve;
 for(let i=0;!fight.state.result&&fight.state.turn==='right';i++){
  const s=fight.state,moves=rules.legalMoves(s);
  if(i>=100||!moves.length)fail();
  const {a,b}=moves[randomInt(moves.length)];
  const r=rules.swap(s,{side:'right',a,b,revision:s.revision});
  if(!r.ok)fail();
  fight.state=r.state;
 }
 if(!fight.state.result)return;
 delete p.pve;
 if(fight.state.result.winner!=='left'){p.lastHunt='Поражение';return}
 const id=fight.id,m=B.MONSTERS[id],drops=B.rollDrops(id,tier,Math.random,p.faction,tier,1,level);
 const xp=Math.round(H.xpReward(m,tier,level,level)*(F.perk(p.faction,'world')?1.15:1)),coins=Math.round(drops.coins*F.perk(p.faction,'coins'));
 if(!Number.isSafeInteger(xp)||xp<0||!Number.isSafeInteger(coins)||coins<0)fail();
 p.xp+=xp;p.coins+=coins;p.wins++;
 const e=p.bestiary[id]??={wins:0,tier};e.wins++;e.tier=Math.max(e.tier,tier);
 for(const r of drops.resources){const k=r.kind+':'+r.tier;p.resources[k]=(p.resources[k]||0)+r.n}
 if(drops.item)p.items.push({...drops.item,uid:randomUUID()});
 p.lastHunt=m.name+' · Победа! Опыт +'+xp+' · Монеты +'+coins;
}
module.exports={act,info};
