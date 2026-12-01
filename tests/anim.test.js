// Бесконечные анимации должны идти на видеокарте (только transform и opacity) — см. tools/audit-anim.js. Запуск: node tests/anim.test.js
const assert = require('assert');
const { bad } = require('../tools/audit-anim.js');
assert.deepStrictEqual(Object.keys(bad), [], 'тяжёлые бесконечные анимации: ' + Object.keys(bad).join(', ') + ' — переведите на transform/opacity или внесите в ALLOW с объяснением');
console.log('anim: тест пройден');

/* Боевые уведомления не перекрываются и старые таймеры не стирают новые эффекты. */
{
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const game = fs.readFileSync(path.join(__dirname, '../js/game.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../css/style.css'), 'utf8');
  class El {
    constructor() { this.children = []; this.dataset = {}; this.className = ''; }
    appendChild(el) { el.parent = this; this.children.push(el); }
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter(e => e !== this); this.parent = null; } }
    querySelector(sel) { return this.children.find(e => e.className.split(' ').includes(sel.slice(1))); }
    get firstElementChild() { return this.children[0]; }
    setAttribute() {}
  }
  const fighter = new El(), board = new El(), timers = [];
  const source = game.slice(game.indexOf('function showFloat('), game.indexOf('// Сообщение о восставшем'));
  const api = vm.runInNewContext(source + '\n({showFloat, boardFeedback});', {
    fEl: () => fighter, boardEl: board, document: { createElement: () => new El() },
    setTimeout: cb => timers.push(cb),
  });
  api.showFloat('left', 'Каскад ×2', 'cascade');
  api.showFloat('left', 'Каскад ×3', 'cascade');
  api.showFloat('left', '+10', 'heal');
  api.showFloat('left', 'Блок!', 'block');
  api.showFloat('left', 'Ярость!', 'crit');
  const stack = fighter.querySelector('.battle-notices');
  assert.strictEqual(stack.children.length, 3);
  assert.deepStrictEqual(stack.children.map(e => e.dataset.kind), ['heal', 'block', 'crit']);
  timers.shift()(); // таймер первой, уже заменённой подписи
  assert.strictEqual(stack.children.length, 3);
  api.boardFeedback('cascade'); const old = board.children[0];
  api.boardFeedback('bonus');
  assert.strictEqual(board.children.length, 1);
  assert.notStrictEqual(board.children[0], old);
  for (const cb of timers.splice(0, 5)) cb();
  assert.strictEqual(board.children.length, 1);
  for (const cb of timers) cb();
  assert.strictEqual(board.children.length, 0);
  assert.strictEqual(fighter.children.length, 0);
  assert.ok(css.includes('.fighter .dmg {'));
  assert.ok(css.includes('.center-pop.dmg {'));
  assert.ok(css.includes('.board-feedback.cascade'));
}
