'use strict';
// Builds the single cumulative HM 3.0.2 update archive (sources + migrations + deploy/rollback tools)
// and validates the original graphics/fonts present on the VPS without duplicating ~55 MB of art.
// Usage:
//   node ops/hm-3.0.2-archive.cjs build <repo-root> <out.tar.gz>
//   node ops/hm-3.0.2-archive.cjs verify <archive.tar.gz>
//   node ops/hm-3.0.2-archive.cjs --verify-resources <site-root> [art-files.js]
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const VERSION = '3.0.2';
const TOP = 'hm-3.0.2';
const ARCHIVE_NAME = 'hm-3.0.2-update.tar.gz';
const REQUIRED_SPELL_ART = ['vow', 'resonance', 'wind'].flatMap(name => [
  'art/spells/ability-' + name + '.webp',
  'art/spells/ability-' + name + '-art.webp'
]);
const REQUIRED_FILES = [
  'ops/hm-3.0.2-archive.cjs',
  'ops/hm-deploy-3.0.2.cjs',
  'ops/online-accounts-install.cjs',
  'ops/hm004/install.sh',
  'ops/hm004/refresh.cjs',
  'ops/hm005/install.sh',
  'ops/hm005/package.cjs',
  'ops/hm005/package.py',
  'ops/hm005/refresh.cjs',
  'ops/hm005/refresh.sql',
  'ops/accounts-consent-v1.sql',
  'server/accounts/api.cjs',
  'server/accounts/cloud.cjs',
  'server/accounts/login.cjs',
  'server/accounts/runtime.cjs',
  'server/accounts/hm-network-http.cjs',
  'server/accounts/hm-network-identity.cjs',
  'js/hm-account-client.js',
  'js/hm-online-account.js',
  'js/hm-campaign.js',
  'js/hm-network-battle.js',
  'js/art-files.js',
  'index.html',
  'network-lobby.html'
];
const README = `# Хрупкий мир 3.0.2 — накопительный архив обновления HM

Единый архив исходников и установочных модулей для ветки integration/hm-3.0.2.
Графика и шрифты в архив не дублируются: установщик и диагностика проверяют их наличие
на сервере (каталоги art/ и fonts/ и все ссылки из js/art-files.js и css).

## Состав

- ops/hm-deploy-3.0.2.cjs — накопительный установщик (check / install / встроенный откат).
- ops/hm004, ops/hm005 — исходники и установщики/refresh/rollback этапов 004 и 005,
  schema.sql, refresh.sql, service.conf, admin.js и аналитические модули.
- ops/online-accounts-install.cjs, ops/accounts-consent-v1.sql, ops/database-v1.sh — backend
  аккаунтов wip_auth и общая блокировка /run/hm-deploy.lock.
- server/accounts — единый API /api/v1/, вход по коду, согласие, облачные сохранения и история.
- js/, css/, fonts/, tools/ — клиент, сборщик online, модули и проверка ресурсов.
- ARCHIVE-MANIFEST.json — SHA-256 всех файлов архива.
- README-HM-3.0.2.md — этот файл.

## Установка на VPS (Ubuntu 24.04, root)

1. Распаковать архив вне каталога сайта, например:
   mkdir -p /root/hm-3.0.2-src && tar -xzf hm-3.0.2-update.tar.gz -C /root/hm-3.0.2-src --strip-components=1
2. Проверить целостность архива и наличие графики/шрифтов на сервере:
   node /root/hm-3.0.2-src/ops/hm-3.0.2-archive.cjs verify hm-3.0.2-update.tar.gz
   node /root/hm-3.0.2-src/ops/hm-3.0.2-archive.cjs --verify-resources /путь/к/сайту
   (каталог сайта должен содержать art/ и fonts/; при отсутствии файлов установка запрещена).
3. Сделать штатные резервные копии и проверить план без изменений:
   cd /root/hm-3.0.2-src
   node ops/hm-deploy-3.0.2.cjs check /путь/к/online
4. Выполнить накопительную установку/обновление:
   node ops/hm-deploy-3.0.2.cjs install /путь/к/online
   Уже установленные 004/005 обновляются безопасным refresh с бэкапами
   /root/hm004-refresh-* и /root/hm005-refresh-*. При ошибке завершённые этапы
   откатываются автоматически в обратном порядке.

## Диагностика после установки

- /api/v1/status на wipgame.ru и wiparena.ru: ready:true, login:true, свой game, без consentVersion
  (согласие выключено до юридического согласования).
- Без cookie: /api/v1/save, /api/v1/history, /api/v1/history/1, /api/v1/restore — 401;
  /qa/hm/hero — 401; /qa/hm/campaign — 410; admin.wipgame.ru /api/analytics/online — 403.
- systemctl show hm-analytics.service -p Environment --value содержит HM_ANALYTICS_DB=wip_hm.
- ls -d /root/hm004-refresh-* /root/hm005-refresh-* /root/online-accounts-* (если этапы обновлялись).
- journalctl -u hm-analytics -u wip-hm-network -u wip-id-hm -u wip-id-psr -u wip-api-hm -n 100 --no-pager.
- Проверить в браузере главную страницу /: кнопка «Аккаунт» открывает вход по почте;
  /online/: вход, бой двух игроков с серверным таймером, сохранение и загрузка прогресса
  на втором устройстве, история/восстановление ревизии, выход.

## Откат

Использовать точные команды, напечатанные установщиком, в обратном порядке этапов:
1. node ops/online-accounts-install.cjs --rollback /root/online-accounts-XXXX
2. node ops/hm005/refresh.cjs --rollback /root/hm005-refresh-XXXX
   (для свежей установки 005 — bash /root/hm005.XXXXXXXX/rollback.sh)
3. node ops/hm004/refresh.cjs --rollback /root/hm004-refresh-XXXX
   (для свежей установки 004 — bash /root/hm004.XXXXXXXX/rollback.sh)
Добавочные таблицы/колонки (identity_v1.consents, hm_arena.online_peak) откат не удаляет:
они безопасны для прежней версии. Не удалять роли и базы вручную без разбора.
`;

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}
function readArtFiles(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch { throw Error('art-files.js not found: ' + file); }
  const parsed = vm.runInNewContext(text + '\nART_FILES', {}, { timeout: 1000 });
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Invalid ART_FILES manifest');
  return parsed;
}
function inside(root, rel) {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) return false;
  const resolved = path.resolve(root, rel);
  const base = path.resolve(root);
  return resolved === base || resolved.startsWith(base + path.sep);
}
function verifyResources(root, manifestFile) {
  const base = path.resolve(root);
  if (!fs.existsSync(base)) throw Error('Resource root not found: ' + base);
  const candidates = manifestFile
    ? [manifestFile]
    : [path.join(base, 'js', 'art-files.js'), path.resolve(__dirname, '..', 'js', 'art-files.js')];
  const manifest = candidates.find(file => fs.existsSync(file));
  if (!manifest) throw Error('art-files.js not found in ' + candidates.join(' or '));
  const artFiles = readArtFiles(manifest);
  const entries = Object.entries(artFiles);
  if (entries.length < 100) throw Error('Unexpectedly small ART_FILES manifest: ' + entries.length);
  const missing = [];
  let artChecked = 0;
  for (const [key, rel] of entries) {
    if (typeof key !== 'string' || !inside(base, rel)) { missing.push('bad-path:' + String(rel)); continue; }
    const file = path.join(base, rel);
    let stat;
    try { stat = fs.statSync(file); } catch { missing.push(rel); continue; }
    if (!stat.isFile() || stat.size < 500) missing.push(rel + ' (missing or truncated)');
    artChecked++;
  }
  for (const rel of REQUIRED_SPELL_ART) {
    let stat;
    try { stat = fs.statSync(path.join(base, rel)); } catch { missing.push(rel); continue; }
    if (!stat.isFile() || stat.size < 500) missing.push(rel + ' (missing or truncated)');
  }
  const cssDirs = [path.join(base, 'online', 'css'), path.join(base, 'css')].filter(dir => fs.existsSync(dir));
  let cssChecked = 0;
  for (const dir of cssDirs) {
    for (const name of fs.readdirSync(dir).filter(file => file.endsWith('.css'))) {
      const cssFile = path.join(dir, name);
      const text = fs.readFileSync(cssFile, 'utf8');
      for (const match of text.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/g)) {
        const ref = (match[1] ?? match[2] ?? match[3] ?? '').split(/[?#]/)[0];
        if (!ref || /^(?:data:|https?:|\/\/)/i.test(ref)) continue;
        const rel = ref.startsWith('/') ? ref.slice(1) : path.relative(base, path.resolve(dir, ref));
        if (!inside(base, rel)) { missing.push(name + ' -> ' + ref); continue; }
        let stat;
        try { stat = fs.statSync(path.join(base, rel)); } catch { missing.push(name + ' -> ' + ref); continue; }
        if (!stat.isFile() || stat.size === 0) missing.push(name + ' -> ' + ref);
        cssChecked++;
      }
    }
  }
  if (!cssDirs.length) missing.push('css directory');
  if (missing.length) {
    const unique = [...new Set(missing)];
    throw Error('Missing or invalid graphic/font resources (' + unique.length + '): ' + unique.slice(0, 12).join(', '));
  }
  return { art: artChecked, requiredSpellArt: REQUIRED_SPELL_ART.length, css: cssChecked, manifest };
}
function walkFiles(root, relDir) {
  const abs = path.join(root, relDir);
  if (!fs.existsSync(abs)) return [];
  const result = [];
  const visit = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) result.push(path.relative(root, full).split(path.sep).join('/'));
    }
  };
  visit(abs);
  return result;
}
function selectArchiveFiles(repo) {
  const files = new Set();
  for (const rel of [
    'index.html', 'network-lobby.html', 'hero.html', 'manifest.webmanifest', 'package.json',
    'package-lock.json', 'docs/hm-3.0.2-state.md', 'docs/hm-accounts-3.0.2.md'
  ]) {
    if (!fs.existsSync(path.join(repo, rel))) throw Error('Required source missing: ' + rel);
    files.add(rel);
  }
  for (const dir of ['ops', 'js', 'css', 'fonts', 'tools', 'server/accounts', 'admin-analytics']) {
    for (const rel of walkFiles(repo, dir)) files.add(rel);
  }
  for (const rel of REQUIRED_FILES) if (!files.has(rel)) throw Error('Required source missing: ' + rel);
  return [...files].sort();
}
function tarHeader(name, size, type) {
  const header = Buffer.alloc(512, 0);
  let short = name, prefix = '';
  if (Buffer.byteLength(name) > 100) {
    const cut = name.lastIndexOf('/', 154);
    if (cut <= 0) throw Error('Path too long for ustar: ' + name);
    prefix = name.slice(0, cut);
    short = name.slice(cut + 1);
    if (Buffer.byteLength(prefix) > 155 || Buffer.byteLength(short) > 100) throw Error('Path too long for ustar: ' + name);
  }
  if (Buffer.byteLength(short) > 100) throw Error('Path too long for ustar: ' + name);
  header.write(short, 0, 100, 'utf8');
  header.write('0000644\0', 100, 8, 'ascii');
  header.write('0000000\0', 108, 8, 'ascii');
  header.write('0000000\0', 116, 8, 'ascii');
  header.write(size.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
  header.write('00000000000\0', 136, 12, 'ascii');
  header.fill(0x20, 148, 156);
  header.write(type, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  if (prefix) header.write(prefix, 345, 155, 'utf8');
  return header;
}
function packTar(entries) {
  const chunks = [];
  for (const entry of entries) {
    const fullName = TOP + '/' + entry.path;
    if (entry.type === 'dir') {
      chunks.push(tarHeader(fullName.replace(/\/?$/, '/'), 0, '5'));
      continue;
    }
    chunks.push(tarHeader(fullName, entry.data.length, '0'));
    chunks.push(entry.data);
    const pad = (512 - (entry.data.length % 512)) % 512;
    if (pad) chunks.push(Buffer.alloc(pad, 0));
  }
  chunks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(chunks);
}
function buildArchive(repo, outFile) {
  const root = path.resolve(repo);
  const out = path.resolve(outFile);
  const resources = verifyResources(root);
  const selected = selectArchiveFiles(root);
  const dirs = new Set();
  for (const rel of selected) {
    const parts = rel.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  const entries = [...dirs].sort().map(rel => ({ path: rel, type: 'dir' }));
  const manifestFiles = [];
  for (const rel of selected) {
    const data = fs.readFileSync(path.join(root, rel));
    entries.push({ path: rel, type: 'file', data });
    manifestFiles.push({ path: rel, size: data.length, sha256: sha256(data) });
  }
  entries.sort((a, b) => (a.path === b.path ? (a.type === 'dir' ? -1 : 1) : a.path.localeCompare(b.path)));
  const manifest = {
    archive: 'hm-3.0.2-update',
    version: VERSION,
    resources: { art: resources.art, requiredSpellArt: resources.requiredSpellArt, css: resources.css },
    files: manifestFiles
  };
  entries.push({ path: 'ARCHIVE-MANIFEST.json', type: 'file', data: Buffer.from(JSON.stringify(manifest, null, 2) + '\n') });
  entries.push({ path: 'README-HM-3.0.2.md', type: 'file', data: Buffer.from(README) });
  entries.sort((a, b) => (a.path === b.path ? 0 : a.path.localeCompare(b.path)));
  const tar = packTar(entries);
  const gz = zlib.gzipSync(tar, { level: 9, mtime: 0 });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.rmSync(out, { force: true });
  fs.writeFileSync(out, gz);
  return {
    output: out, bytes: gz.length, files: manifestFiles.length + 2,
    sha256: sha256(gz), resources: manifest.resources
  };
}
function parseTar(tar) {
  const entries = new Map();
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every(byte => byte === 0)) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const full = (prefix ? prefix + '/' : '') + name;
    const sizeText = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const size = parseInt(sizeText, 8);
    const type = header.subarray(156, 157).toString('ascii');
    if (!Number.isSafeInteger(size) || size < 0) throw Error('Invalid tar entry size: ' + full);
    const dataStart = offset + 512;
    const data = tar.subarray(dataStart, dataStart + size);
    if (type === '0') entries.set(full, Buffer.from(data));
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}
function extractArchive(file, dest) {
  const tar = zlib.gunzipSync(fs.readFileSync(file));
  const entries = parseTar(tar);
  const prefix = TOP + '/';
  const base = path.resolve(dest);
  for (const [name, data] of entries) {
    if (!name.startsWith(prefix)) continue;
    const rel = name.slice(prefix.length);
    if (!inside(base, rel)) throw Error('Unsafe archive path: ' + name);
    const target = path.join(base, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  return entries.size;
}
function verifyArchive(file) {
  const tar = zlib.gunzipSync(fs.readFileSync(file));
  const entries = parseTar(tar);
  const manifestBuf = entries.get(TOP + '/ARCHIVE-MANIFEST.json');
  if (!manifestBuf) throw Error('ARCHIVE-MANIFEST.json missing');
  const manifest = JSON.parse(manifestBuf.toString('utf8'));
  if (manifest.version !== VERSION || !Array.isArray(manifest.files) || !manifest.files.length) throw Error('Invalid archive manifest');
  const seen = new Set();
  for (const item of manifest.files) {
    const data = entries.get(TOP + '/' + item.path);
    if (!data) throw Error('Missing manifest file in archive: ' + item.path);
    if (data.length !== item.size || sha256(data) !== item.sha256) throw Error('Checksum mismatch: ' + item.path);
    seen.add(item.path);
  }
  for (const rel of REQUIRED_FILES) if (!seen.has(rel)) throw Error('Archive missing required source: ' + rel);
  if (!entries.has(TOP + '/README-HM-3.0.2.md')) throw Error('Archive README missing');
  return { files: manifest.files.length, resources: manifest.resources };
}
function main() {
  const args = process.argv.slice(2);
  if (args[0] === 'build' && args.length === 3) {
    const result = buildArchive(args[1], args[2]);
    console.log('ARCHIVE OK', result.output, 'files=' + result.files, 'bytes=' + result.bytes, 'sha256=' + result.sha256, JSON.stringify(result.resources));
    return;
  }
  if (args[0] === 'verify' && args.length === 2) {
    const result = verifyArchive(args[1]);
    console.log('ARCHIVE VERIFY OK files=' + result.files, JSON.stringify(result.resources));
    return;
  }
  if (args[0] === '--verify-resources' && (args.length === 2 || args.length === 3)) {
    const result = verifyResources(args[1], args[2]);
    console.log('RESOURCES OK art=' + result.art + ' spellArt=' + result.requiredSpellArt + ' css=' + result.css + ' manifest=' + result.manifest);
    return;
  }
  console.error('Usage: node ops/hm-3.0.2-archive.cjs build <repo-root> <out.tar.gz> | verify <archive.tar.gz> | --verify-resources <site-root> [art-files.js]');
  process.exitCode = 2;
}

module.exports = { VERSION, ARCHIVE_NAME, REQUIRED_FILES, README, verifyResources, buildArchive, verifyArchive, extractArchive, parseTar };

if (require.main === module) {
  try { main(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
