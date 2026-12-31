// Тесты подбора графики: какая фигура героя показывается по надетому и что происходит, если картинки нет.
// Запуск: node tests/art.test.js
const assert = require('assert');
global.Tiers = require('../js/tiers.js');
global.Balance = require('../js/balance.js');
global.Gear = require('../js/items.js');
const fs = require('fs'), path = require('path'), vm = require('vm');

// Используем именно манифест игры, а не искусственный каталог всех файлов на диске.
const root = path.join(__dirname, '..');
global.ART_FILES = vm.runInNewContext(fs.readFileSync(path.join(root, 'js/art-files.js'), 'utf8') + '\nART_FILES');
const Art = require('../js/art.js');

// каждый файл из манифеста существует и не пустой
for (const [k, f] of Object.entries(ART_FILES)) assert.ok(fs.statSync(path.join(__dirname, '..', f)).size > 500, k);
// Фоны, шрифты и другие ресурсы, подключённые напрямую из CSS, тоже должны существовать.
const cssDir = path.join(root, 'css');
const direct = new Set();
// Arena CSS lives inline. package.cjs copies these art files to /online/hall/.
const arenaHtml = ['network-lobby.html','ops/hm005/call.js','ops/hm005/banners.js','ops/hm005/presence.js','css/ui-theme.css'].map(f => fs.readFileSync(path.join(root,f),'utf8')).join('\n');
for(const [,name] of arenaHtml.matchAll(/url\('\/online\/hall\/([\w.-]+)'\)/g)){
  const src=path.join(root,'art/hall',name);
  assert.ok(fs.existsSync(src),name);
  direct.add(src);
}
for (const file of fs.readdirSync(cssDir).filter(f => f.endsWith('.css'))) {
  const css = fs.readFileSync(path.join(cssDir, file), 'utf8');
  for (const [, url] of css.matchAll(/url\(\s*['"]?([^)'"\s]+)['"]?\s*\)/g)) {
    if (!url.startsWith('../')) continue;
    const asset = path.resolve(cssDir, url);
    assert.ok(fs.existsSync(asset), file + ': ' + url);
    direct.add(asset);
  }
}
// Допустимы изображения вне манифеста, только когда они явно используются в CSS.
function checkArt(dir) {
  for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
    const asset = path.join(dir, file.name);
    if (file.isDirectory()) checkArt(asset);
    else if (file.name.endsWith('.webp')) {
      const key = path.relative(path.join(root, 'art'), asset).split(path.sep).join('/').slice(0, -5);
      assert.ok(Art.has(key) || direct.has(asset), 'изображение не подключено: ' + key);
    }
  }
}
checkArt(path.join(root, 'art'));

const worn = (ids) => { let g = Gear.emptyLoadout(); const slots = { 'sword-novice': 'main', 'shield-wood': 'off', 'leather-head': 'head', 'leather-chest': 'chest', 'leather-arms': 'arms', 'leather-legs': 'legs' };
  for (const id of ids) g = Gear.equip(g, id, slots[id] || (Gear.item(id).type === 'shield' ? 'off' : (Gear.item(id).type.startsWith('weapon') ? 'main' : Gear.item(id).type))); return g; };

// стартовая одежда → фигура 1; металл → 2; три вещи своего набора → 3
assert.strictEqual(Art.bodyLevel('human', worn(['sword-novice', 'shield-wood', 'leather-head', 'leather-chest'])), 1);
assert.strictEqual(Art.bodyLevel('human', worn(['sword-two', 'guard-shield', 'guard-head', 'guard-chest'])), 2);
assert.strictEqual(Art.bodyLevel('human', worn(['crown-sword', 'crown-shield', 'crown-head', 'crown-chest'])), 3);
assert.strictEqual(Art.bodyLevel('human', null), 1);

// если нужной картинки нет — берётся ближайшая; если нет ни одной — null (игра рисует старой SVG-фигурой)
Art.has; // манифест уже загружен
const have = (k) => Art.has(k);
if (have('heroes/elf-f-body-1') && !have('heroes/elf-f-body-3')) assert.strictEqual(Art.bodyKey('elf-f', worn(['crown-sword', 'crown-shield', 'crown-head'])), 'heroes/elf-f-body-1');
assert.strictEqual(Art.bodyKey('nobody', null), null);
assert.strictEqual(Art.hasBody('nobody'), false);
assert.strictEqual(Art.hasMonster('no-such-monster'), false);
assert.strictEqual(Art.hasPortrait('no-such'), false);
// пол без картинки (например, «human-f» до загрузки) не подставляет чужой — игра рисует старой SVG-фигурой
if (have('heroes/human-m-portrait') && !have('heroes/human-f-portrait')) assert.strictEqual(Art.hasPortrait('human-f'), false);

// обёртки возвращают SVG с картинкой внутри (старый код заменяет '<svg ' в начале строки)
if (Art.hasPortrait('dwarf-m')) assert.ok(Art.portrait('dwarf-m').startsWith('<svg ') && Art.portrait('dwarf-m').includes('<image'));
if (Art.hasMonster('rat')) assert.ok(Art.monster('rat', '#e5483f').startsWith('<svg '));

// у каждого вида из бестиария есть портрет: файл из art/monsters или векторный рисунок из monsterart.js
// (Дракон рисуется фигурой из figures.js — см. renderAvatar в game.js)
{
  global.Art = Art;
  const Bestiary = require('../js/bestiary.js');
  const MonsterArt = require('../js/monsterart.js');
  for (const id of Object.keys(Bestiary.MONSTERS)) {
    if (id === 'dragon') continue;
    assert.ok(Art.hasMonster(id) || MonsterArt.has(id), `нет портрета существа: ${id}`);
    assert.ok(MonsterArt.bust(id, 3).startsWith('<svg'), `пустой портрет: ${id}`);
  }
  for (const id of ['lynx', 'hedgehog']) assert.ok(MonsterArt.has(id), `нет векторного рисунка: ${id}`);
}

console.log('art: все тесты пройдены');
