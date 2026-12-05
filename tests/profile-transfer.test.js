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
  const ctx = vm.createContext({ console, localStorage, window: { localStorage, addEventListener() {} }, setTimeout, clearTimeout });
  vm.runInContext(source, ctx);
  return { store, run: code => vm.runInContext(code, ctx) };
}
const first = device();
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
console.log('profile transfer: перенос, резервная копия и повторная загрузка пройдены');
