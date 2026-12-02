// Каждый скрипт игры должен разбираться без ошибок (игра грузит их как обычные скрипты — одна опечатка ломает всё).
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'js');
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
  try { execFileSync(process.execPath, ['--check', path.join(dir, f)], { stdio: 'pipe' }); }
  catch (e) { throw new Error('синтаксическая ошибка в js/' + f + ': ' + String(e.stderr || e.message).split('\n').slice(0, 4).join(' | ')); }
}
console.log('syntax: все скрипты разбираются');
// Незакрытый @media не вызывает JS-ошибку, но прячет последующие правила.
const cssDir = path.join(__dirname, '..', 'css');
for (const f of fs.readdirSync(cssDir).filter(x => x.endsWith('.css'))) {
  const clean = fs.readFileSync(path.join(cssDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
  let depth = 0;
  for (const ch of clean) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    if (depth < 0) throw new Error('Лишняя закрывающая скобка: css/' + f);
  }
  if (depth) throw new Error('Незакрытая CSS-секция: css/' + f);
}
console.log('syntax: CSS-секции закрыты');
