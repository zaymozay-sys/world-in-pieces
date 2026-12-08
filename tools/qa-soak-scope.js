// Conservative soak selection. Unknown paths and manual runs always require 30.
const fs = require('node:fs');
const assert = require('node:assert/strict');
function battlesFor(paths) {
  const cosmetic = p => /^css\/[^/].*\.css$/.test(p) || /^docs\//.test(p) ||
    ['README.md', 'HANDOFF.md', 'js/en.js', 'js/whatsnew.js'].includes(p);
  return paths.length > 0 && paths.every(cosmetic) ? 5 : 30;
}
if (require.main === module) {
  if (process.argv.includes('--self-test')) {
    for (const paths of [['css/theme.css'], ['js/en.js','css/mobile.css'], ['docs/notes.md']]) assert.equal(battlesFor(paths),5);
    for (const paths of [[], ['js/engine.js'], ['js/combat.js','css/theme.css'], ['js/game.js'], ['js/screens.js'], ['js/version.js'], ['index.html'], ['tests/audit3.soak.e2e.js'], ['tools/auditlib.js'], ['package.json'], ['.github/workflows/solo-performance.yml'], ['server/index.js'], ['unknown']]) assert.equal(battlesFor(paths),30);
    console.log('Soak scope: conservative selection tests passed');
  } else {
    console.log(battlesFor(fs.readFileSync(0, 'utf8').split('\0').filter(Boolean)));
  }
}
module.exports = { battlesFor };
