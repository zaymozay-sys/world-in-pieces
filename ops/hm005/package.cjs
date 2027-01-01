'use strict';
// Node.js equivalent of package.py. Builds the single 005 install tree from the repository checkout.
// Usage: node ops/hm005/package.cjs <repo-root> <new-output-dir>
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const src = path.resolve(process.argv[2] || '.');
const pkg = __dirname;
const out = path.resolve(process.argv[3] || '');
if (!process.argv[3]) {
  console.error('Usage: node ops/hm005/package.cjs <repo-root> <new-output-dir>');
  process.exit(2);
}
if (fs.existsSync(out)) throw Error('Output directory already exists: ' + out);
fs.mkdirSync(out, { recursive: false });

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}
function source(rel) {
  if (!/^[a-zA-Z0-9_./-]+$/.test(rel) || rel.includes('..')) throw Error('Invalid source path: ' + rel);
  return fs.readFileSync(path.join(src, rel), 'utf8');
}
function replaceOnce(text, oldText, newText) {
  const first = text.indexOf(oldText);
  if (first < 0 || text.indexOf(oldText, first + oldText.length) >= 0) throw Error('Expected exactly one match: ' + oldText);
  return text.slice(0, first) + newText + text.slice(first + oldText.length);
}
function countOf(text, needle) {
  let n = 0, i = 0;
  while ((i = text.indexOf(needle, i)) >= 0) { n++; i += needle.length; }
  return n;
}
function write(rel, text) {
  const target = path.join(out, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text);
}
function check(file) {
  const r = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  if (r.status !== 0) throw Error('node --check failed: ' + file);
}

for (const [folder, names] of [
  ['js', ['tiers', 'balance', 'hero', 'items', 'factions', 'stones', 'runes', 'elixirs', 'combat', 'ammo', 'village', 'bestiary', 'medals'].map(k => k + '.js')],
  ['server/accounts', ['hm-hero-model.cjs', 'hm-network-http.cjs', 'hm-network-identity.cjs']],
  ['tools', ['hm-authoritative-card.cjs', 'hm-authoritative-battle.cjs', 'hm-authoritative-core.cjs', 'hm-authoritative-server.cjs', 'hm-authoritative-effects.cjs', 'hm-tactical-offline.cjs', 'hm-tactical-server.cjs', 'hm-tactical-rules.cjs']],
]) {
  for (const name of names) copyFile(path.join(src, folder, name), path.join(out, 'core', folder, name));
}
fs.cpSync(path.join(src, 'tools', 'vendor', 'hm-core'), path.join(out, 'core', 'tools', 'vendor', 'hm-core'), { recursive: true });
for (const name of fs.readdirSync(pkg)) {
  if (/^hm-authoritative-.*\.cjs$/.test(name)) copyFile(path.join(pkg, name), path.join(out, 'core', 'tools', name));
}
copyFile(path.join(pkg,'hm-elo.cjs'),path.join(out,'core/server/accounts/hm-elo.cjs'));
copyFile(path.join(pkg,'bracket.cjs'),path.join(out,'core/tools/bracket.cjs'));
copyFile(path.join(src,'server/src/rating.js'),path.join(out,'core/server/accounts/rating.cjs'));
copyFile(path.join(pkg, 'hm-live.cjs'), path.join(out, 'core', 'server', 'accounts', 'hm-live.cjs'));
for (const name of ['admin.js', 'hm-authoritative-faces.cjs', 'hm-spark-vault.cjs', 'heart-model.json', 'hm-heart.cjs', 'spark-model.json', 'spark-vault.sql', 'hm-analytics-http.cjs', 'hm-analytics-summary.cjs', 'schema.sql', 'install.sh', 'rollback.sh', 'README.md', 'service.conf']) {
  const from = path.join(pkg, name);
  if (fs.existsSync(from)) copyFile(from, path.join(out, name));
}

// Build /online/ from the current client, matching tools/hm-online-build.py with local sources.
const root = path.join(out, 'online');
for(const asset of fs.readdirSync(path.join(pkg,'promo351')))copyFile(path.join(pkg,'promo351',asset),path.join(root,asset));
fs.mkdirSync(root, { recursive: true });
let html = source('index.html');
const scripts = [...html.matchAll(/<script src="(js\/[^"?]+)/g)].map(m => m[1])
  .filter(p => !new Set(['js/en.js', 'js/devjump.js', 'js/update.js', 'js/boot.js', 'js/telemetry.js', 'js/hm-account-client.js', 'js/hm-online-account.js']).has(p));
const styles = [...html.matchAll(/href="(css\/[^"?]+)/g)].map(m => m[1]);
const files = Object.fromEntries([...scripts, ...styles].map(p => [p, source(p)]));
if (!scripts.includes('js/hm-network-battle.js')) throw Error('js/hm-network-battle.js is not included by index.html');
if (!files["js/version.js"].includes("GAME_VERSION = '3.5.1'")) throw Error("Expected 3.5.1");
if (countOf(files['js/balance.js'], 'unlockAll: true') !== 1) throw Error('Unexpected unlockAll flag in js/balance.js');
files['js/balance.js'] = files['js/balance.js'].replaceAll('unlockAll: true', 'unlockAll: false');
for (const p of scripts) {
  files[p] = files[p]
    .replaceAll('Profile.data.testAllSpells = enabled', 'Profile.data.testAllSpells = false')
    .replaceAll('Profile.data.testX10 = enabled', 'Profile.data.testX10 = false')
    .replaceAll('Profile.data.testX10 ? 10 : 1', '1')
    .replaceAll('data.testX10 ? 10 : 1', '1')
    .replaceAll('!ordinary || data.testX10', '!ordinary');
}
for (const p of styles) {
  write(path.join('online', p), files[p].replaceAll('../art/', '/art/').replaceAll('../fonts/', '/fonts/'));
}
html = html.replace(/<script[^>]*>[\s\S]*?<\/script>/g, '');
html = html.replace('<head>', '<head><base href="/">').replaceAll('href="css/', 'href="/online/css/');
html = html.replace('</body>', '<script src="/online/battle.js"></script></body>');
write('online/battle.html', html);

// Embed the same production-only transport in the battle and campaign bundles.
files['js/hm-network-lobby.js'] = fs.readFileSync(path.join(pkg,'hm-network-lobby.js'),'utf8');
let battleSource = scripts.map(p => files[p]).join(';\n').replaceAll('/network-lobby.html#return', '/online/arena.html#return');
battleSource = `(function(localStorage){\n${battleSource}\n;startHMArena();\n})({getItem(k){return k==='gem-muted'?window.localStorage.getItem(k):null},setItem(k,v){if(k==='gem-muted')window.localStorage.setItem(k,v)},removeItem(){}});\n`;
write('online/battle.js', battleSource);

let lobby = source('network-lobby.html').replaceAll('/#hm-arena', '/online/battle.html#hm-arena').replaceAll('/js/hm-network-', '/online/hm-network-').replaceAll('/js/hm-account-client.js', '/online/hm-account-client.js');
write('online/arena.html', lobby);
for(const file of ['meet-signs.webp','meet-faces.webp','meet-tools.webp','meet-views.webp','meet-frames.webp','heraldry.webp','stands.webp','gallery.webp','shields.webp','cup.svg'])
 copyFile(path.join(src,'art/hall',file),path.join(out,'online/hall',file));
write('online/index.html', html.replace('/online/battle.js', '/online/campaign.js'));
write('online/campaign.js', replaceOnce(source('js/hm-campaign.js'), 'game.js?hm307fix1', 'game.js?hm351'));

let inv = files['js/inventory.js']
  .replaceAll('const Profile = (() => {', 'const Profile = (() => { const localStorage=window.HMCampaignStorage;')
  .replaceAll('window.WipCloud?.capture', 'void')
  .replaceAll('importSave(json, requireBackup = false) {', 'importSave(json, requireBackup = false) {return false;')
  .replaceAll('reset() {', 'reset() {return false;');
inv = replaceOnce(inv, '} catch (e) { loadFailed = raw !== null; }', '} catch (e) { if (raw !== null) throw e; loadFailed = false; }');
inv = replaceOnce(inv, '  try { settle(); }', "  if (loadFailed) throw Error('Invalid server profile');\n  try { settle(); }");
inv = replaceOnce(inv, 'catch (e) { data = fresh(); settle(); lastFixes =', 'catch (e) { if (raw !== null) throw e; data = fresh(); settle(); lastFixes =');
inv = replaceOnce(inv, "window.addEventListener('storage', (ev) => { if (ev.key === KEY || ev.key === null) markStale(); });", 'void 0;');
if (!inv.includes('const localStorage=window.HMCampaignStorage')) throw Error('Online inventory storage replacement failed');
const boot = source('js/boot.js').replace("if (typeof Net === 'undefined') return;", 'return;');
let campaign = scripts.map(p => (p === 'js/inventory.js' ? inv : files[p])).join(';\n');
campaign = campaign.replaceAll('/network-lobby.html', '/online/arena.html').replaceAll('_t("Полный экран")', '_t("Во весь экран")');
write('online/game.js', campaign + ';\n' + boot);
for (const p of ['hm-account-client.js', 'hm-online-account.js', 'hm-network-lobby.js', 'hm-network-lobby-ui.js']) {
  write(path.join('online', p), source('js/' + p).replaceAll('/network-lobby.html', '/online/arena.html').replaceAll('/#hm-arena', '/online/battle.html#hm-arena'));
}
write('online/screen.js', source('js/hm-online-screen.js'));
for (const page of ['index', 'battle', 'arena']) {
  let text = fs.readFileSync(path.join(root, page + '.html'), 'utf8');
  text = text.replace(/<link\b[^>]*\brel=["']manifest["'][^>]*>|<meta\b[^>]*\bname=["']apple-mobile-web-app-capable["'][^>]*>/gi, '');
  text = text.replace('</head>', '<link rel="manifest" href="/online/app.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes"></head>');
  const accountScripts = page === 'index' ? '<script src="/online/hm-account-client.js"></script><script src="/online/hm-online-account.js"></script>' : '';
  text = text.replace('</body>', '<script src="/online/screen.js"></script>' + accountScripts + '</body>');
  fs.writeFileSync(path.join(root, page + '.html'), text);
}
// The online manifest lives one directory below the shared artwork.
const icons = JSON.parse(source('manifest.webmanifest')).icons.map(icon => ({ ...icon, src: '/' + icon.src }));
write('online/app.webmanifest', JSON.stringify({
  name: 'Хрупкий мир Онлайн', short_name: 'ХМ', scope: '/online/', start_url: '/online/',
  display: 'fullscreen', background_color: '#211b14', icons
}));

// Production-only overrides from ops/hm005.
copyFile(path.join(pkg,'arena-items.sql'),path.join(out,'arena-items.sql'));
copyFile(path.join(pkg,"arena-social.sql"),path.join(out,"arena-social.sql"));
copyFile(path.join(pkg,'moods350.webp'),path.join(root,'moods350.webp'));
copyFile(path.join(pkg,'relics350.webp'),path.join(root,'relics350.webp'));
fs.writeFileSync(path.join(root,'crossroads350.svg'),require('./art350.cjs')());
copyFile(path.join(pkg,'collection349.webp'),path.join(root,'collection349.webp'));
copyFile(path.join(pkg,'../faces349/knights.webp'),path.join(root,'knights349.webp'));
copyFile(path.join(pkg,'arena-sw.js'),path.join(root,'arena-sw.js'));
copyFile(path.join(pkg,'maintenance.html'),path.join(root,'maintenance.html'));
for (const name of ['presence.js', 'hm-network-lobby.js', 'hm-network-lobby-ui.js']) {
  copyFile(path.join(pkg, name), path.join(root, name));
}
for (const page of ['index', 'battle', 'arena']) {
  const target = path.join(root, page + '.html');
  let text = fs.readFileSync(target, 'utf8');
  text = text.replace('</body>', '<script src="/online/presence.js?hm351"></script></body>');
  text = text.replace('Проверочный сетевой режим без рейтинговых наград.', 'Бой на ваших персонажах без рейтинговых наград.');
  text = text.replace(/<form id="hero-create".*?<\/form>/g, '<form id="hero-create" hidden></form>');
  text = text.replace(/src="(\/online\/[^"]+\.js)"/g, 'src="$1?hm351"');
  fs.writeFileSync(target, text);
}

const facesUI=fs.readFileSync(path.join(pkg,'faces-ui.js'),'utf8')+';\n';
for(const file of ['battle.js','game.js','presence.js','hm-network-lobby-ui.js']){
 const dst=path.join(root,file);
 fs.writeFileSync(dst,facesUI+fs.readFileSync(dst,'utf8'));
}
const brotherhood=fs.readFileSync(path.join(pkg,'brotherhood.js'),'utf8');
for(const name of ['presence.js','hm-network-lobby-ui.js']){
 const dest=path.join(root,name);
 fs.writeFileSync(dest,fs.readFileSync(path.join(pkg,'call.js'),'utf8')+'\n'+brotherhood+'\n'+fs.readFileSync(path.join(pkg,'banners.js'),'utf8')+'\n'+fs.readFileSync(dest,'utf8'));
}
const chronicle=fs.readFileSync(path.join(pkg,'chronicle.js'),'utf8');
for(const file of [path.join(root,'presence.js'),path.join(out,'admin.js')])fs.writeFileSync(file,fs.readFileSync(path.join(pkg,'words350.js'),'utf8')+fs.readFileSync(file,'utf8'));
for(const file of [path.join(root,'hm-network-lobby-ui.js'),path.join(out,'admin.js')]){
 const content=fs.readFileSync(file,'utf8');
 fs.writeFileSync(file,chronicle+'\n'+content);
}
for (const name of fs.readdirSync(root)) {
  if (name.endsWith('.js')) check(path.join(root, name));
}
for (const folder of [path.join(out, 'core', 'server', 'accounts'), path.join(out, 'core', 'tools')]) {
  for (const name of fs.readdirSync(folder)) {
    if (name.endsWith('.cjs') || name.endsWith('.js')) check(path.join(folder, name));
  }
}
for (const name of ['admin.js']) check(path.join(out, name));
console.log('HM 005 package built:', out, 'scripts:', scripts.length, 'styles:', styles.length);
