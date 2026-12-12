// Проверка обычного переноса героя между устройствами без браузера и без сети.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const files = [...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/<script src="js\/([^"]+)"><\/script>/g)].map(m => m[1].split('?')[0]);
const KEY = 'gem-match-profile-v2';
const source = files.slice(0, files.indexOf('inventory.js') + 1).map(f => fs.readFileSync(path.join(root, 'js', f), 'utf8')).join('\n');
function device(entries = [], fail = () => false) {
  const store = new Map(entries);
  const localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => { if (fail(k)) throw Error('storage full'); store.set(k, String(v)); }, removeItem: k => store.delete(k) };
  const ctx = vm.createContext({ console, localStorage, window: { localStorage, addEventListener() {} }, setTimeout, clearTimeout, canEditGear: () => true });
  vm.runInContext(source, ctx);
  return { store, run: code => vm.runInContext(code, ctx) };
}
const first = device();
// Обычный противник получает проверенную поправку прогноза; особые бои и тестовый режим — нет.
assert.equal(first.run(`{
  const sc = Bestiary.scaled('rat', 1), m = {max:sc.hp,dmg:sc.dmg,stats:sc.stats,ai:sc.ai};
  const raw = Combat.winChance(Profile.battlePreview(), m, 'rat');
  const z = Math.log(Math.max(.0001,raw)/Math.max(.0001,1-raw));
  const calibrated = 1/(1+Math.exp(-(-.12994+.84962*z)));
  Profile.dangerPreview(m,'rat')===raw && Math.abs(Profile.dangerPreview(m,'rat',true)-calibrated)<1e-12 && calibrated>0 && calibrated<1;
}`), true);
assert.equal(first.run(`{
  const sc = Bestiary.scaled('rat', 1), m = {max:sc.hp,dmg:sc.dmg,stats:sc.stats,ai:sc.ai};
  Profile.data.testX10=true;
  const same=Profile.dangerPreview(m,'rat',true)===Combat.winChance(Profile.battlePreview(),m,'rat');
  delete Profile.data.testX10; same;
}`), true);
const hero = first.run(`Profile.data.name = 'Герой'; Profile.exportSave()`);
const second = device();
const previous = second.run('Profile.exportSave()');
assert.equal(second.run(`Profile.importSave(${JSON.stringify(hero)})`), true);
assert.deepEqual(JSON.parse(second.store.get(KEY + '-before-import')), JSON.parse(previous));
assert.equal(JSON.parse(second.store.get(KEY)).name, 'Герой');
const reloaded = device(second.store);
assert.equal(reloaded.run('Profile.data.name'), 'Герой');
assert.equal(reloaded.run("Profile.backupSave('previous')"), second.store.get(KEY + '-before-import'));
assert.equal(reloaded.run('Profile.restorePreviousSave()'), true);
assert.equal(reloaded.run('Profile.data.name'), JSON.parse(previous).name);
assert.equal(JSON.parse(reloaded.store.get(KEY + '-before-import')).name, 'Герой');
assert.equal(reloaded.run('Profile.restorePreviousSave()'), true);
assert.equal(reloaded.run('Profile.data.name'), 'Герой');
const blocked = device(reloaded.store, k => k === KEY + '-before-import');
assert.equal(blocked.run('Profile.restorePreviousSave()'), false);
assert.equal(blocked.run('Profile.data.name'), 'Герой');
const blockedMain = device(reloaded.store, k => k === KEY);
assert.equal(blockedMain.run('Profile.restorePreviousSave()'), false);
assert.equal(blockedMain.run('Profile.data.name'), 'Герой');
assert.equal(blockedMain.store.get(KEY + '-before-import'), reloaded.store.get(KEY + '-before-import'));
// Обрыв записи: исходный текст должен сохраниться отдельно для восстановления.
const partial = '{"name":"Герой"';
const recovered = device([[KEY, partial]]);
assert.equal(recovered.store.get(KEY + '-bak'), partial);
assert.equal(recovered.run("Profile.backupSave('original')"), partial);
assert.ok(recovered.run('Profile.saveFixes.length > 0'));
// Повреждённые вложенные поля не должны обнулять уже созданного героя.
const damaged = JSON.parse(hero);
Object.assign(damaged, { faction: 'dwarf', wins: 3, xp: 95, coins: 733 });
damaged.elixirs.bag = null;
damaged.medals.earned = [null];
const damagedText = JSON.stringify(damaged);
const repaired = device([[KEY, damagedText]]);
assert.equal(repaired.run('Profile.data.name'), 'Герой');
assert.equal(repaired.run('Profile.data.faction'), 'dwarf');
assert.equal(repaired.run('Profile.data.wins'), 3);
assert.equal(repaired.run('Profile.data.xp'), 95);
assert.equal(repaired.run('Profile.data.coins'), 733);
assert.equal(repaired.store.get(KEY + '-bak'), damagedText);
assert.equal(repaired.run('Profile.save()'), true);
assert.equal(device(repaired.store).run('Profile.data.wins'), 3);
// Обычный сценарий оружейной: комплект сохраняет экземпляр, а не его копию.
const armory = device();
assert.equal(armory.run(`Profile.savePreset('Основной')`), true);
assert.equal(armory.run(`Profile.data.loadout.main = null; !Profile.canSellItem(Profile.data.equipmentPresets[0].slots.main)`), true);
assert.equal(armory.run(`Profile.applyPreset(0)`), null);
assert.equal(armory.run(`Profile.data.loadout.main === Profile.data.equipmentPresets[0].slots.main`), true);
assert.equal(armory.run(`{
  const e = Gear.makeEntry('sword-novice', 1); Profile.addItem(e); Profile.toggleFavorite(e.uid);
  !Profile.canSellItem(e.uid) && Profile.saleQuote([e.uid]) === null;
}`), true);
assert.equal(armory.run(`{
  const e = Gear.makeEntry('sword-novice', 1); Profile.addItem(e);
  const q = Profile.saleQuote([e.uid]), before = Profile.data.coins;
  Profile.sellItems(q.uids, q.total);
  !Profile.item(e.uid) && Profile.data.coins === before + q.total;
}`), true);
// Износ сохранённой вещи не приводит к частичному переодеванию героя.
assert.equal(armory.run(`{
  const uid = Profile.data.equipmentPresets[0].slots.main;
  Profile.item(uid).dur = 0; Profile.data.loadout.main = null;
  const before = JSON.stringify(Profile.data.loadout);
  !!Profile.applyPreset(0) && before === JSON.stringify(Profile.data.loadout);
}`), true);
// Профиль старой версии после смены фракции: чужая вещь остаётся в сумке.
const oldHero = device();
const oldSave = oldHero.run(`{
  Profile.data.xp = Hero.totalFor(40); Profile.data.faction = 'elf';
  const e = Gear.makeEntry('crown-sword', 3); Profile.data.items.push(e); Profile.data.loadout.main = e.uid;
  Profile.exportSave();
}`);
const converted = device([[KEY, oldSave]]);
assert.equal(converted.run('Profile.data.loadout.main'), null);
assert.equal(converted.run("Profile.data.items.some(e => e.id === 'crown-sword')"), true);
assert.equal(converted.store.get(KEY + '-bak'), oldSave);
// Переходы нескольких уровней, таланты и выбор заклинаний переживают обычное сохранение.
const progress = device();
assert.equal(progress.run('Profile.addXp(Hero.totalFor(15)).to'), 15);
assert.equal(progress.run('Profile.talentLeft()'), 3);
assert.equal(progress.run("Profile.addTalent('power')"), true);
assert.equal(progress.run('Profile.talentLeft()'), 2);
const spell = progress.run('Profile.spellLoadout()[0]');
assert.equal(progress.run(`Profile.toggleSpell(${JSON.stringify(spell)})`), true);
assert.equal(progress.run(`{
  const lv = Profile.levelInfo(), per = Hero.xpReward({xp:1}, Hero.tierFor(lv.level), lv.level, lv.level);
  const n = Math.ceil((lv.need-lv.into)/per);
  Profile.xpTip(lv).includes('≈'+n);
}`), true);
const progressReloaded = device(progress.store);
assert.equal(progressReloaded.run('Profile.level()'), 15);
assert.equal(progressReloaded.run('Profile.talentLeft()'), 2);
assert.equal(progressReloaded.run('Profile.data.talents.power'), 1);
assert.equal(progressReloaded.run(`Profile.spellLoadout().includes(${JSON.stringify(spell)})`), false);
console.log('profile transfer: перенос, резервная копия и повторная загрузка пройдены');

// A reset must leave the active hero intact if either write fails.
let deniedKey = '';
const resetDevice = device([], k => k === deniedKey);
resetDevice.run('Profile.data.coins = 98765; Profile.save()');
for (const key of [KEY + '-before-reset', KEY]) {
  deniedKey = key;
  assert.equal(resetDevice.run('Profile.reset()'), false);
  assert.equal(resetDevice.run('Profile.data.coins'), 98765);
  assert.equal(JSON.parse(resetDevice.store.get(KEY)).coins, 98765);
}
assert.equal(resetDevice.run('Profile.storageOk'), false);
deniedKey = '';
assert.equal(resetDevice.run('Profile.save() && Profile.storageOk'), true);
assert.equal(resetDevice.run('Profile.reset()'), true);
assert.equal(JSON.parse(resetDevice.run("Profile.backupSave('reset')")).coins, 98765);
assert.notEqual(JSON.parse(resetDevice.store.get(KEY)).coins, 98765);
assert.equal(resetDevice.run("Profile.importSave(Profile.backupSave('reset'),true)"), true);
assert.equal(resetDevice.run('Profile.data.coins'), 98765);

for (const moved of [false, true]) {
  const d = device();
  d.run(`Profile.data.lair = {id:'L0',step:0,len:3,tier:2,hp:null};
    Profile.data.monster = {id:'test',lair:'L0'};
    Profile.data.map = {seed:123,lairCd:{L1:42}};
    Profile.battleStart();${moved ? 'Profile.battleMoved();' : ''}`);
  const reload = device([...d.store]);
  assert.equal(reload.run('Profile.data.lair === null'), moved);
  assert.equal(reload.run('Profile.data.map.lairCd.L1'),42);
  const cd = reload.run('Profile.data.map.lairCd.L0');
  if (moved) {
    assert.ok(cd > Date.now());
    assert.equal(device([...reload.store]).run('Profile.data.map.lairCd.L0'), cd);
  } else assert.equal(cd, undefined);
}
