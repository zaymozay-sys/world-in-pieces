'use strict';
// Deploy/update the shared wip_auth backend used by the /online/ 3.0.2 clients.
// Run as root after the updated /online/ package is in place:
//   /opt/wip-runtime/node24/bin/node ops/online-accounts-install.cjs [online-dir]
// The migration is additive; WIP_CONSENT_VERSION remains off until configured by the operator.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'server', 'accounts');
const MIGRATION = path.join(__dirname, 'accounts-consent-v1.sql');
const APP = '/opt/wip-accounts-1';
const NODE = '/opt/wip-runtime/node24/bin';
const NGINX = '/etc/nginx/sites-enabled/wip-games';
const UNITS = '/etc/systemd/system';
const GAMES = { hm: 'wipgame.ru', psr: 'wiparena.ru' };
const RUNTIME_FILES = ['api.cjs', 'login.cjs', 'cloud.cjs', 'runtime.cjs'];
const SERVICES = ['wip-id-hm', 'wip-api-hm', 'wip-id-psr', 'wip-api-psr'];
const ONLINE_ROOT = /^\/(?:opt|srv|var\/www)\/[A-Za-z0-9._/-]+$/;

function fail(message) { throw Error(message); }
function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-4).join(' | ');
    fail(cmd + ' failed' + (detail ? ': ' + detail : ''));
  }
  return (result.stdout || '').trim();
}
function apiBlock(game) {
  const site = GAMES[game];
  if (!site) fail('unknown game');
  return `
    location ^~ /api/v1/ {
        client_max_body_size 2100k;
        proxy_pass http://unix:/run/wip-api-${game}.sock:;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_read_timeout 20s;
        proxy_cache off;
        access_log off;
    }`;
}
function insertApiRoutes(text) {
  if (typeof text !== 'string') fail('configuration');
  const marker = 'location ^~ /api/v1/';
  if (text.split(marker).length - 1 === 2) return text;
  if (text.includes(marker)) fail('Incomplete /api/v1/ configuration');
  let out = text;
  for (const [game, site] of Object.entries(GAMES)) {
    const key = '    location = /about { return 301 /about/$is_args$args; }\n'
      + '    location ^~ /about/ { alias /srv/wip-games/about-sites/current/' + site + '/; index index.html; }';
    if (out.split(key).length - 1 !== 1) fail('Missing about configuration for ' + site);
    out = out.replace(key, key + apiBlock(game));
  }
  return out;
}
function unitFiles(app, node) {
  const result = {};
  for (const game of Object.keys(GAMES)) {
    for (const kind of ['id', 'api']) {
      const name = 'wip-' + kind + '-' + game;
      const owner = kind === 'id' ? 'wip_' + game : 'www-data';
      const role = kind === 'id' ? 'wip_auth' : 'wip_' + game;
      result[name + '.socket'] = `[Unit]
Description=WIP ${kind} ${game} private socket
[Socket]
ListenStream=/run/${name}.sock
SocketUser=${owner}
SocketMode=0600
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
`;
      result[name + '.service'] = `[Unit]
Description=WIP ${kind} ${game}
After=postgresql.service
Requires=${name}.socket
[Service]
User=${role}
WorkingDirectory=${app}
ExecStart=${node}/node ${app}/runtime.cjs ${kind} ${game}
Restart=on-failure
RestartSec=4
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
PrivateDevices=yes
RestrictAddressFamilies=AF_UNIX
CapabilityBoundingSet=
UMask=0077
MemoryMax=180M
TasksMax=32
`;
    }
  }
  return result;
}
function writeAtomic(file, data, mode = 0o644) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let stat = null;
  try { stat = fs.lstatSync(file); } catch {}
  if (stat && stat.isSymbolicLink()) fail('Unexpected symlink: ' + file);
  const targetMode = stat ? stat.mode & 0o777 : mode;
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, data, { mode: targetMode });
  try { fs.chmodSync(tmp, targetMode); } catch {}
  if (stat) { try { fs.chownSync(tmp, stat.uid, stat.gid); } catch {} }
  fs.renameSync(tmp, file);
}
function locateOnline(arg) {
  let found = arg ? [path.resolve(arg)] : [];
  if (!arg) {
    const roots = ['/opt', '/srv', '/var/www'];
    const search = roots.filter(p => fs.existsSync(p));
    const candidates = [];
    for (const root of search) {
      const walk = dir => {
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isFile() && entry.name === 'campaign.js') {
            const folder = path.dirname(full);
            try {
              if (['battle.js', 'arena.html', 'game.js'].every(f => fs.existsSync(path.join(folder, f)))
                && fs.readFileSync(full, 'utf8').includes('HMCampaignStorage')) candidates.push(folder);
            } catch {}
          } else if (entry.isDirectory() && !entry.isSymbolicLink()) walk(full);
        }
      };
      walk(root);
    }
    found = [...new Set(candidates)];
  }
  if (found.length !== 1) fail('Specify the /online/ directory; found ' + found.length);
  const dir = found[0];
  if (!ONLINE_ROOT.test(dir)) fail('Unexpected /online/ path');
  const real = fs.realpathSync(dir);
  if (!ONLINE_ROOT.test(real)) fail('Unexpected /online/ real path');
  for (const name of ['campaign.js', 'battle.js', 'arena.html', 'game.js', 'hm-account-client.js', 'hm-online-account.js']) {
    const file = path.join(real, name);
    if (!fs.existsSync(file)) fail('Missing /online/ file: ' + name + ' (deploy the new /online/ package first)');
  }
  const arena = fs.readFileSync(path.join(real, 'arena.html'), 'utf8');
  const index = fs.readFileSync(path.join(real, 'index.html'), 'utf8');
  if (!arena.includes('id="consent"') || !arena.includes('/online/hm-account-client.js')) {
    fail('/online/arena.html does not contain the account/consent client; deploy the new /online/ package first');
  }
  if (!index.includes('/online/hm-account-client.js') || !index.includes('/online/hm-online-account.js')) {
    fail('/online/index.html does not contain the account client; deploy the new /online/ package first');
  }
  return real;
}
function backupDir() {
  const dir = fs.mkdtempSync('/root/online-accounts-');
  fs.chmodSync(dir, 0o700);
  return dir;
}
function backupFile(backup, file, saved = file.replace(/^\/+/, '')) {
  if (!fs.existsSync(file)) return false;
  const dest = path.join(backup, saved);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(file, dest);
  return true;
}
function restoreFile(backup, file, existed, saved = file.replace(/^\/+/, '')) {
  if (existed) {
    const source = path.join(backup, saved);
    writeAtomic(file, fs.readFileSync(source));
    try {
      const stat = fs.statSync(source);
      fs.chmodSync(file, stat.mode & 0o777);
    } catch {}
  } else {
    try { fs.unlinkSync(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}
function writeManifest(backup, manifest) {
  writeAtomic(path.join(backup, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 0o600);
}
function migrationSql() {
  const sql = fs.readFileSync(MIGRATION, 'utf8');
  if (!sql.includes("current_database() <> 'wip_auth'")) fail('Unexpected migration');
  return "SET lock_timeout='5s';\n" + sql;
}
function applyMigration() {
  const result = spawnSync('runuser', ['-u', 'wip_auth', '--', 'psql', '-X', '-w', '-v', 'ON_ERROR_STOP=1', '-d', 'wip_auth'], {
    input: migrationSql(), encoding: 'utf8'
  });
  if (result.error) throw result.error;
  if (result.status !== 0) fail('Consent migration failed: ' + (result.stderr || result.stdout || '').trim().split('\n').slice(-3).join(' | '));
}
function curl(args) {
  return run('curl', args);
}
function probeStatus(site) {
  let last = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return JSON.parse(curl(['--resolve', site + ':443:127.0.0.1', '-fsS', '--max-time', '15', 'https://' + site + '/api/v1/status']));
    } catch (error) { last = error; spawnSync('sleep', ['1']); }
  }
  throw last;
}
function verifyHttp() {
  for (const [game, site] of Object.entries(GAMES)) {
    const status = probeStatus(site);
    if (!status || status.ready !== true || !(status.login === true || status.login === false) || status.game !== game) fail('Unexpected status for ' + site);
    if (Object.keys(status).some(key => !['game', 'ready', 'login', 'consentVersion'].includes(key))) fail('Unexpected status fields for ' + site);
    const code = curl(['--resolve', site + ':443:127.0.0.1', '-sS', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '15', 'https://' + site + '/api/v1/save']);
    if (code !== '401') fail('Guest access check failed for ' + site);
    if (game === 'hm') {
      const arena = curl(['--resolve', site + ':443:127.0.0.1', '-fsS', '--max-time', '15', 'https://' + site + '/online/arena.html']);
      if (!arena.includes('id="consent"') || !arena.includes('/online/hm-account-client.js')) fail('Served /online/ account UI mismatch');
    }
  }
}
function commitRuntime(backup, targets) {
  for (const name of RUNTIME_FILES) {
    const target = path.join(APP, name);
    const existed = fs.existsSync(target);
    const saved = existed ? 'runtime/' + name : null;
    if (existed) backupFile(backup, target, saved);
    writeAtomic(target, fs.readFileSync(path.join(SOURCE, name)));
    targets.push({ file: target, existed, saved });
    run(path.join(NODE, 'node'), ['--check', target]);
  }
}
function installFresh(onlineDir) {
  if (fs.existsSync(APP)) fail('Unexpected install folder ' + APP);
  for (const name of Object.keys(unitFiles(APP, NODE))) {
    if (fs.existsSync(path.join(UNITS, name))) fail('Unit already installed ' + name);
  }
  const confPath = fs.realpathSync(NGINX);
  const oldConf = fs.readFileSync(confPath, 'utf8');
  if (oldConf.includes('location ^~ /api/v1/')) fail('API location already present');
  const newConf = insertApiRoutes(oldConf);
  const backup = backupDir();
  backupFile(backup, confPath, 'nginx.conf');
  const written = [];
  const units = unitFiles(APP, NODE);
  const socketUnits = Object.keys(units).filter(name => name.endsWith('.socket'));
  let confChanged = false, appCreated = false;
  try {
    run('systemctl', ['start', 'wip-games-backup.service']);
    run('systemctl', ['start', 'wip-db-backup.service']);
    applyMigration();
    fs.mkdirSync(APP, { mode: 0o755 });
    appCreated = true;
    for (const name of RUNTIME_FILES) {
      const target = path.join(APP, name);
      writeAtomic(target, fs.readFileSync(path.join(SOURCE, name)));
      run(path.join(NODE, 'node'), ['--check', target]);
      written.push({ file: target, existed: false, saved: null });
    }
    run(path.join(NODE, 'npm'), ['install', '--prefix', APP, '--ignore-scripts', '--no-audit', '--no-fund', '--save-exact', 'pg@8.13.1']);
    for (const [name, data] of Object.entries(units)) {
      writeAtomic(path.join(UNITS, name), data);
      written.push({ file: path.join(UNITS, name), existed: false, saved: null });
    }
    writeAtomic(confPath, newConf);
    confChanged = true;
    run('nginx', ['-t']);
    run('systemctl', ['daemon-reload']);
    run('systemctl', ['enable', '--now', ...socketUnits]);
    run('systemctl', ['restart', ...SERVICES]);
    run('systemctl', ['reload', 'nginx']);
    verifyHttp();
    writeManifest(backup, {
      version: 1, fresh: true, onlineDir, app: APP, files: written,
      nginx: { path: confPath, changed: true, saved: 'nginx.conf' },
      services: SERVICES, socketUnits
    });
    fs.writeFileSync(path.join(APP, 'installed'), '');
    return { onlineDir, backup };
  } catch (error) {
    try { run('systemctl', ['disable', '--now', ...socketUnits]); } catch {}
    try { run('systemctl', ['stop', ...SERVICES]); } catch {}
    for (const item of [...written].reverse()) restoreFile(backup, item.file, item.existed, item.saved);
    if (confChanged) {
      try { writeAtomic(confPath, oldConf); run('nginx', ['-t']); run('systemctl', ['reload', 'nginx']); } catch {}
    }
    try { run('systemctl', ['daemon-reload']); } catch {}
    if (appCreated) { try { fs.rmSync(APP, { recursive: true, force: true }); } catch {} }
    fail('Fresh accounts install failed and was rolled back (backup ' + backup + '): ' + error.message);
  }
}
function updateExisting(onlineDir) {
  if (!fs.existsSync(path.join(APP, 'installed'))) fail('Unexpected install folder ' + APP);
  const units = unitFiles(APP, NODE);
  for (const name of Object.keys(units)) {
    if (!fs.existsSync(path.join(UNITS, name))) fail('Missing installed unit ' + name);
  }
  for (const name of RUNTIME_FILES) {
    run(process.execPath, ['--check', path.join(SOURCE, name)]);
  }
  const confPath = fs.realpathSync(NGINX);
  const oldConf = fs.readFileSync(confPath, 'utf8');
  const newConf = insertApiRoutes(oldConf);
  const confChanged = newConf !== oldConf;
  const backup = backupDir();
  backupFile(backup, confPath, 'nginx.conf');
  const targets = [];
  let nginxTouched = false, servicesRestarted = false;
  try {
    run('systemctl', ['start', 'wip-games-backup.service']);
    run('systemctl', ['start', 'wip-db-backup.service']);
    applyMigration();
    if (confChanged) {
      try {
        writeAtomic(confPath, newConf);
        nginxTouched = true;
        run('nginx', ['-t']);
      } catch (e) {
        writeAtomic(confPath, oldConf);
        nginxTouched = false;
        throw e;
      }
    }
    commitRuntime(backup, targets);
    run('systemctl', ['restart', ...SERVICES]);
    servicesRestarted = true;
    if (nginxTouched) run('systemctl', ['reload', 'nginx']);
    verifyHttp();
    writeManifest(backup, {
      version: 1, fresh: false, onlineDir, app: APP, files: targets,
      nginx: { path: confPath, changed: confChanged, saved: 'nginx.conf' },
      services: SERVICES, socketUnits: []
    });
    return { onlineDir, backup };
  } catch (error) {
    for (const item of [...targets].reverse()) restoreFile(backup, item.file, item.existed, item.saved);
    if (nginxTouched) {
      try { writeAtomic(confPath, oldConf); run('nginx', ['-t']); run('systemctl', ['reload', 'nginx']); } catch {}
    }
    if (servicesRestarted) { try { run('systemctl', ['restart', ...SERVICES]); } catch {} }
    fail('Accounts update failed and was rolled back (backup ' + backup + '): ' + error.message);
  }
}
function validManifestPath(file) {
  return typeof file === 'string' && path.isAbsolute(file) && !file.split(/[\\/]/).includes('..');
}
function validSavedPath(backup, saved) {
  if (typeof saved !== 'string' || !saved || path.isAbsolute(saved)) return false;
  const parts = saved.split(/[\\/]/);
  if (parts.includes('..') || parts.includes('')) return false;
  const full = path.resolve(backup, saved);
  const base = path.resolve(backup);
  return full.startsWith(base + path.sep) && fs.existsSync(full);
}
function rollbackBackup(backup, exec = run) {
  const root = path.resolve(backup);
  if (!/^online-accounts-[A-Za-z0-9]+$/.test(path.basename(root))) fail('Unexpected backup path');
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')); }
  catch { fail('Backup manifest missing or unreadable: ' + root); }
  if (!manifest || manifest.version !== 1 || typeof manifest.fresh !== 'boolean'
    || !Array.isArray(manifest.files) || !Array.isArray(manifest.services) || !Array.isArray(manifest.socketUnits)
    || !manifest.nginx || typeof manifest.nginx !== 'object') fail('Invalid backup manifest');
  for (const item of manifest.files) {
    if (!item || !validManifestPath(item.file) || typeof item.existed !== 'boolean') fail('Invalid manifest file entry');
    if (item.existed && !validSavedPath(root, item.saved)) fail('Missing saved file for ' + item.file);
  }
  if (!validManifestPath(manifest.nginx.path) || typeof manifest.nginx.changed !== 'boolean') fail('Invalid manifest nginx entry');
  if (manifest.nginx.changed && !validSavedPath(root, manifest.nginx.saved)) fail('Missing saved nginx configuration');
  if (manifest.fresh && !validManifestPath(manifest.app)) fail('Invalid manifest application path');
  const errors = [];
  const attempt = (label, fn) => { try { fn(); } catch (error) { errors.push(label + ': ' + error.message); } };
  const attemptRun = (cmd, args) => attempt(cmd + ' ' + args.join(' '), () => exec(cmd, args));
  if (manifest.fresh) {
    if (manifest.socketUnits.length) attemptRun('systemctl', ['disable', '--now', ...manifest.socketUnits]);
    if (manifest.services.length) attemptRun('systemctl', ['stop', ...manifest.services]);
  }
  for (const item of [...manifest.files].reverse()) {
    attempt('restore ' + item.file, () => restoreFile(root, item.file, item.existed, item.saved));
  }
  if (manifest.nginx.changed) {
    attempt('restore nginx configuration', () => {
      const source = path.join(root, manifest.nginx.saved);
      writeAtomic(manifest.nginx.path, fs.readFileSync(source));
      try { fs.chmodSync(manifest.nginx.path, fs.statSync(source).mode & 0o777); } catch {}
    });
  }
  if (manifest.fresh) {
    attemptRun('systemctl', ['daemon-reload']);
    if (manifest.nginx.changed) {
      attemptRun('nginx', ['-t']);
      attemptRun('systemctl', ['reload', 'nginx']);
    }
    attempt('remove ' + manifest.app, () => fs.rmSync(manifest.app, { recursive: true, force: true }));
  } else {
    if (manifest.nginx.changed) {
      attemptRun('nginx', ['-t']);
      attemptRun('systemctl', ['reload', 'nginx']);
    }
    if (manifest.services.length) attemptRun('systemctl', ['restart', ...manifest.services]);
  }
  if (errors.length) fail('Rollback incomplete (' + root + '): ' + errors.join(' | '));
  return { backup: root, fresh: manifest.fresh, files: manifest.files.length };
}
function main() {
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) fail('Root required');
  const args = process.argv.slice(2);
  if (args[0] === '--rollback') {
    if (args.length !== 2) fail('Usage: node ops/online-accounts-install.cjs --rollback /root/online-accounts-XXXX');
    const backup = path.resolve(args[1]);
    if (path.dirname(backup) !== '/root' || !/^online-accounts-[A-Za-z0-9]+$/.test(path.basename(backup))) fail('Unexpected backup path');
    const rolled = rollbackBackup(backup);
    console.log('ONLINE ACCOUNTS ROLLED BACK', rolled.backup);
    return;
  }
  if (args.length > 1 || args[0] && args[0].startsWith('-')) fail('Usage: node ops/online-accounts-install.cjs [online-dir] | --rollback /root/online-accounts-XXXX');
  const onlineDir = locateOnline(args[0]);
  if (!fs.existsSync(path.join(NODE, 'node'))) fail('Node runtime missing');
  if (!fs.existsSync(path.join(SOURCE, 'runtime.cjs'))) fail('Accounts source missing');
  let locked = false;
  try {
    fs.mkdirSync('/run/online-accounts.lock', { mode: 0o700 });
    locked = true;
  } catch { fail('Another accounts deployment is running'); }
  try {
    const deployed = fs.existsSync(APP) ? updateExisting(onlineDir) : installFresh(onlineDir);
    console.log('ONLINE ACCOUNTS OK', deployed.onlineDir);
    console.log('ONLINE ACCOUNTS BACKUP', deployed.backup);
  } finally {
    if (locked) { try { fs.rmdirSync('/run/online-accounts.lock'); } catch {} }
  }
}
module.exports = { apiBlock, insertApiRoutes, unitFiles, locateOnline, verifyHttp, rollbackBackup };

if (require.main === module) {
  try { main(); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
