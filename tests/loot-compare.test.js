const assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs');
const Gear = require('../js/items.js'), Combat = require('../js/combat.js'), Hero = require('../js/hero.js');
const items = ['wand-dagger','guard-shield','berserk-axe','guard-head'].map((id,i)=>({id,uid:'u'+i,tier:1}));
const data = {items, faction:'human',loadout:{main:'u0',off:'u1'},stash:['u2','u3']};
const Profile = {data, level:()=>10, budget:()=>Infinity, item:u=>items.find(e=>e.uid===u),
  equippedUid:u=>Object.values(data.loadout).includes(u),
  gear:()=>Object.fromEntries(Gear.SLOTS.map(s=>[s,Profile.item(data.loadout[s])||null])),
  isSandbox:()=>false,save:()=>false,totalStats:g=>Gear.statsFor(g,10)};
const fit = vm.runInNewContext(fs.readFileSync(require.resolve('../js/loot-compare.js'),'utf8')+'\n;LootCompare', {Gear,Combat,Hero,Profile,_t:s=>s});
const original = JSON.stringify(data), plan = fit.preview('u2','main');
assert.equal(plan.error,undefined);
assert.equal(plan.loadout.main,'u2');
assert.equal(plan.loadout.off,null);
assert.deepEqual(Array.from(plan.stash).sort(),['u0','u1','u3']);
assert.notDeepEqual(plan.before,plan.after);
assert(fit.preview('u2','off').error);
assert(fit.preview('u1','off').error);
assert(fit.preview('missing','head').error);
assert.equal(fit.preview('u3','head').removed.length,0);
assert.equal(JSON.stringify(data),original);
console.log('Loot preview uses the full loadout and does not change it');
