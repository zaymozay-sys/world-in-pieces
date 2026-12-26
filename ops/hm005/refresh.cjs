'use strict';
// Safe refresh of an already installed HM 005 service (/opt/hm005, /online/, analytics admin and drop-in).
// Usage (root): node ops/hm005/refresh.cjs <package-dir> [online-dir]
//              node ops/hm005/refresh.cjs --rollback /root/hm005-refresh-XXXXXX
// Database changes are additive only (refresh.sql); old core/online/admin files are kept in the backup
// directory so the completed refresh can be reverted in reverse order by the cumulative deployer.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const DEFAULT_PATHS = {
  core: '/opt/hm005',
  analyticsCurrent: '/opt/hm-analytics/current',
  dropin: '/etc/systemd/system/wip-hm-network.service.d/005.conf',
  node: '/opt/wip-runtime/node24/bin/node',
  accountsNodeModules: '/opt/wip-accounts-1/node_modules',
  lock: '/run/hm-deploy.lock'
};
const DEFAULT_ONLINE_ROOTS = ['/opt', '/srv', '/var/www'];
const SERVICES = ['wip-hm-network', 'hm-analytics'];
const REQUIRED_PACKAGE_FILES = [
  'core/server/accounts/hm-live.cjs', 'service.conf', 'admin.js',
  'hm-analytics-http.cjs', 'hm-analytics-summary.cjs',
  'online/arena.html', 'online/hm-account-client.js', 'online/hm-online-account.js'
];

function fail(message) { throw Error(message); }
function withinRoots(file, roots) {
  const resolved = path.resolve(file);
  return roots.some(root => {
    const base = path.resolve(root);
    if (resolved === base) return true;
    const rel = path.relative(base, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return false;
    return rel.split(/[\\/]/).every(part => part && part !== '.' && part !== '..');
  });
}
function validAbsolute(file) {
  return typeof file === 'string' && path.isAbsolute(file) && !file.split(/[\\/]/).includes('..');
}
function defaultRun(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    encoding: 'utf8', input: options.input, cwd: options.cwd, maxBuffer: 64 * 1024 * 1024
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (cmd === 'curl') console.error('CURL ERROR:', args.join(' '), 'status:', result.status, 'signal:', result.signal);
    const detail = (result.stderr || result.stdout || '').trim().split(/\r?\n/).slice(-6).join(' | ');
    throw Error(cmd + ' failed' + (detail ? ': ' + detail : ''));
  }
  return (result.stdout || '').trim();
}
function createContext(overrides = {}) {
  const paths = { ...DEFAULT_PATHS, ...(overrides.paths || {}) };
  const onlineRoots = overrides.onlineRoots || DEFAULT_ONLINE_ROOTS;
  const backupRoot = overrides.backupRoot || '/root';
  return {
    uid: typeof process.getuid === 'function' ? process.getuid() : 0,
    exists: file => fs.existsSync(file),
    read: file => fs.readFileSync(file, 'utf8'),
    run: defaultRun,
    log: (...args) => console.log(...args),
    ...overrides,
    paths,
    onlineRoots,
    backupRoot
  };
}
function regularFile(file, label) {
  let stat;
  try { stat = fs.lstatSync(file); } catch { fail(label + ' missing: ' + file); }
  if (stat.isSymbolicLink() || !stat.isFile()) fail(label + ' must be a regular file: ' + file);
  return stat;
}
function realDirectory(file, label) {
  let stat;
  try { stat = fs.lstatSync(file); } catch { fail(label + ' missing: ' + file); }
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail(label + ' must be a directory: ' + file);
  return stat;
}
function backupRegular(file, label) {
  let stat;
  try { stat = fs.lstatSync(file); } catch { fail(label); }
  if (stat.isSymbolicLink() || !stat.isFile()) fail(label);
  return stat;
}
function validMode(mode) {
  return Number.isInteger(mode) && mode >= 0 && mode <= 0o777;
}
function assertNoSymlinks(dir, label) {
  let stat;
  try { stat = fs.lstatSync(dir); } catch { fail(label + ' missing: ' + dir); }
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail(label + ' must be a directory: ' + dir);
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) fail('Unexpected symlink in ' + label + ': ' + full);
      if (entry.isDirectory()) stack.push(full);
      else if (!entry.isFile()) fail('Unsupported entry in ' + label + ': ' + full);
    }
  }
}
function validateOnline(ctx, dir) {
  const resolved = path.resolve(dir);
  let real;
  try { real = fs.realpathSync(resolved); } catch { fail('Online directory not found: ' + dir); }
  if (!withinRoots(real, ctx.onlineRoots)) fail('Unexpected /online/ path: ' + real);
  for (const name of ['campaign.js', 'battle.js', 'arena.html', 'game.js']) {
    const file = path.join(real, name);
    let stat;
    try { stat = fs.lstatSync(file); } catch { fail('Missing /online/ file: ' + name + ' in ' + real); }
    if (stat.isSymbolicLink() || !stat.isFile()) {
      fail('/online/ entry must be a regular file: ' + name + ' in ' + real);
    }
  }
  if (!fs.readFileSync(path.join(real, 'campaign.js'), 'utf8').includes('HMCampaignStorage')) {
    fail('Not an HM online directory: ' + real);
  }
  assertNoSymlinks(real, '/online/');
  return real;
}
function locateOnline(ctx, arg) {
  if (arg) return validateOnline(ctx, arg);
  const found = new Set();
  for (const root of ctx.onlineRoots) {
    const walk = dir => {
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) { walk(full); continue; }
        if (!entry.isFile() || entry.name !== 'campaign.js') continue;
        const folder = path.dirname(full);
        try {
          if (['battle.js', 'arena.html', 'game.js'].every(name => fs.existsSync(path.join(folder, name)))
            && fs.readFileSync(full, 'utf8').includes('HMCampaignStorage')) {
            const real = fs.realpathSync(folder);
            if (withinRoots(real, ctx.onlineRoots)) found.add(real);
          }
        } catch {}
      }
    };
    walk(root);
  }
  const list = [...found];
  if (list.length !== 1) fail('Specify the /online/ directory; found ' + list.length);
  return validateOnline(ctx, list[0]);
}
function refreshSql() {
  const file = path.join(__dirname, 'refresh.sql');
  let sql;
  try { sql = fs.readFileSync(file, 'utf8'); } catch { fail('Missing refresh.sql'); }
  if (!sql.includes("current_database()<>'wip_hm'") || !sql.includes('hm_arena.online_peak')) fail('Unexpected refresh SQL');
  return sql + '\n' + fs.readFileSync(path.join(__dirname, 'arena-items.sql'), 'utf8');
}
function overlayTree(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  try { fs.chmodSync(dest, 0o755); } catch {}
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isSymbolicLink()) fail('Unexpected symlink in package: ' + entry.name);
    if (entry.isDirectory()) overlayTree(from, to);
    else if (entry.isFile()) {
      fs.copyFileSync(from, to);
      try { fs.chmodSync(to, 0o644); } catch {}
    } else fail('Unsupported package entry: ' + entry.name);
  }
}
function writeFileAtomic(file, data, mode = 0o644) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let stat = null;
  try { stat = fs.lstatSync(file); } catch {}
  if (stat && stat.isSymbolicLink()) fail('Unexpected symlink: ' + file);
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  fs.writeFileSync(tmp, data, { mode });
  try { fs.chmodSync(tmp, mode); } catch {}
  if (stat) { try { fs.chownSync(tmp, stat.uid, stat.gid); } catch {} }
  fs.renameSync(tmp, file);
}
function validateRefresh(ctx, packageDir, onlineArg) {
  if (ctx.uid !== 0) fail('Root required');
  if (!validAbsolute(packageDir) || !fs.existsSync(packageDir)) fail('Package directory missing: ' + packageDir);
  realDirectory(packageDir, 'Package');
  for (const rel of REQUIRED_PACKAGE_FILES) regularFile(path.join(packageDir, rel), 'Missing package file: ' + rel);
  assertNoSymlinks(path.join(packageDir, 'core'), 'Package core');
  assertNoSymlinks(path.join(packageDir, 'online'), 'Package online');
  const p = ctx.paths;
  realDirectory(p.core, 'HM 005 core');
  regularFile(path.join(p.core, 'server', 'accounts', 'hm-live.cjs'), 'HM 005 core entrypoint');
  regularFile(p.dropin, 'HM 005 service drop-in');
  let analyticsDir;
  try { analyticsDir = fs.realpathSync(p.analyticsCurrent); } catch { fail('HM analytics target missing: ' + p.analyticsCurrent); }
  realDirectory(analyticsDir, 'HM analytics target');
  const accountsDir = path.join(analyticsDir, 'server', 'accounts');
  const adminDir = path.join(analyticsDir, 'admin-analytics');
  realDirectory(accountsDir, 'HM analytics accounts directory');
  realDirectory(adminDir, 'HM analytics admin directory');
  regularFile(path.join(adminDir, 'admin.js'), 'Installed admin panel');
  const onlineDir = locateOnline(ctx, onlineArg);
  const analyticsNames = fs.readdirSync(packageDir)
    .filter(name => /^hm-analytics-.*\.cjs$/.test(name)).sort();
  if (!analyticsNames.length) fail('Missing package analytics files');
  for (const name of analyticsNames) {
    if (!/^hm-analytics-[A-Za-z0-9._-]+\.cjs$/.test(name)) fail('Invalid package analytics file: ' + name);
    regularFile(path.join(packageDir, name), 'Missing package analytics file');
    regularFile(path.join(accountsDir, name), 'Installed analytics file');
  }
  return { analyticsDir, accountsDir, adminDir, analyticsNames, onlineDir, packageDir };
}
function verifyWeb(ctx) {
  const hero = ctx.run('curl', ['--retry', '10', '--retry-connrefused', '--retry-delay', '2',
    '--resolve', 'wipgame.ru:443:127.0.0.1', '-sS', '-o', '/tmp/hm005-health-response', '-w', '%{http_code}',
    '--max-time', '10', 'https://wipgame.ru/qa/hm/hero'
  ]);
  if (hero !== '401') fail('Expected 401 from /qa/hm/hero, got ' + hero);
  const campaign = ctx.run('curl', ['--retry', '10', '--retry-connrefused', '--retry-delay', '2',
    '--resolve', 'wipgame.ru:443:127.0.0.1', '-sS', '-o', '/tmp/hm005-health-response', '-w', '%{http_code}',
    '--max-time', '10', 'https://wipgame.ru/qa/hm/campaign'
  ]);
  if (campaign !== '410') fail('Expected 410 from /qa/hm/campaign, got ' + campaign);
  const admin = ctx.run('curl', ['--retry', '10', '--retry-connrefused', '--retry-delay', '2',
    '-sS', '--max-time', '5', '-o', '/tmp/hm005-health-response', '-w', '%{http_code}',
    '-H', 'Host: admin.wipgame.ru', 'http://127.0.0.1:18145/api/analytics/online'
  ]);
  if (admin !== '403') fail('Expected 403 from admin analytics, got ' + admin);
}
function backupFiles(backup, info, ctx) {
  const dir = path.join(backup, 'analytics');
  fs.mkdirSync(dir, { recursive: true });
  const analytics = info.analyticsNames.map(name => {
    const target = path.join(info.accountsDir, name);
    const mode = fs.statSync(target).mode & 0o777;
    fs.copyFileSync(target, path.join(dir, name));
    try { fs.chmodSync(path.join(dir, name), mode); } catch {}
    return { name, mode };
  });
  const adminTarget = path.join(info.adminDir, 'admin.js');
  const adminMode = fs.statSync(adminTarget).mode & 0o777;
  fs.copyFileSync(adminTarget, path.join(backup, 'admin.js'));
  try { fs.chmodSync(path.join(backup, 'admin.js'), adminMode); } catch {}
  const dropinMode = fs.statSync(ctx.paths.dropin).mode & 0o777;
  fs.copyFileSync(ctx.paths.dropin, path.join(backup, '005.conf'));
  try { fs.chmodSync(path.join(backup, '005.conf'), dropinMode); } catch {}
  return {
    version: 1,
    core: ctx.paths.core,
    onlineDir: info.onlineDir,
    analyticsDir: info.analyticsDir,
    dropin: ctx.paths.dropin,
    adminMode,
    dropinMode,
    analytics
  };
}
function restoreState(ctx, backup, state) {
  const errors = [];
  const attempt = (label, fn) => { try { fn(); } catch (error) { errors.push(label + ': ' + error.message); } };
  const attemptRun = (label, cmd, args) => attempt(label, () => ctx.run(cmd, args));
  attemptRun('stop services', 'systemctl', ['stop', ...SERVICES]);
  const oldCore = path.join(backup, 'core-old');
  if (fs.existsSync(oldCore)) {
    attempt('restore core', () => {
      fs.rmSync(state.core, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(state.core), { recursive: true });
      fs.renameSync(oldCore, state.core);
    });
  }
  const oldOnline = path.join(backup, 'online-old');
  if (fs.existsSync(oldOnline)) {
    attempt('restore online', () => {
      fs.rmSync(state.onlineDir, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(state.onlineDir), { recursive: true });
      fs.renameSync(oldOnline, state.onlineDir);
    });
  }
  const accountsDir = path.join(state.analyticsDir, 'server', 'accounts');
  for (const item of state.analytics) {
    attempt('restore analytics ' + item.name, () => {
      const saved = path.join(backup, 'analytics', item.name);
      if (!fs.existsSync(saved)) fail('Missing analytics backup');
      writeFileAtomic(path.join(accountsDir, item.name), fs.readFileSync(saved), item.mode);
    });
  }
  attempt('restore admin', () => {
    const saved = path.join(backup, 'admin.js');
    if (!fs.existsSync(saved)) fail('Missing admin backup');
    writeFileAtomic(path.join(state.analyticsDir, 'admin-analytics', 'admin.js'), fs.readFileSync(saved), state.adminMode || 0o644);
  });
  attempt('restore drop-in', () => {
    const saved = path.join(backup, '005.conf');
    if (!fs.existsSync(saved)) fail('Missing drop-in backup');
    writeFileAtomic(state.dropin, fs.readFileSync(saved), state.dropinMode || 0o644);
  });
  attemptRun('daemon-reload', 'systemctl', ['daemon-reload']);
  attemptRun('start services', 'systemctl', ['start', ...SERVICES]);
  if (errors.length) fail('Rollback incomplete (' + backup + '): ' + errors.join(' | '));
  return { backup };
}
function validateManifest(ctx, backup, manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)
    || manifest.version !== 1 || !validAbsolute(manifest.core) || !validAbsolute(manifest.onlineDir)
    || !validAbsolute(manifest.analyticsDir) || !validAbsolute(manifest.dropin)
    || !validMode(manifest.adminMode) || !validMode(manifest.dropinMode)
    || !Array.isArray(manifest.analytics) || !manifest.analytics.length) fail('Invalid refresh manifest');
  if (manifest.core !== ctx.paths.core || manifest.dropin !== ctx.paths.dropin) fail('Refresh target changed since backup');
  if (!withinRoots(path.resolve(manifest.onlineDir), ctx.onlineRoots)) fail('Invalid online target in refresh manifest');
  let currentAnalytics;
  try { currentAnalytics = fs.realpathSync(ctx.paths.analyticsCurrent); } catch { fail('HM analytics target missing'); }
  if (path.resolve(manifest.analyticsDir) !== currentAnalytics) fail('HM analytics target changed since refresh');
  const seen = new Set();
  for (const item of manifest.analytics) {
    if (!item || typeof item !== 'object' || Array.isArray(item)
      || typeof item.name !== 'string' || !/^hm-analytics-[A-Za-z0-9._-]+\.cjs$/.test(item.name)
      || item.name.includes('..') || !validMode(item.mode) || seen.has(item.name)) {
      fail('Invalid refresh manifest entry');
    }
    seen.add(item.name);
    backupRegular(path.join(backup, 'analytics', item.name), 'Missing analytics backup: ' + item.name);
  }
  for (const rel of ['admin.js', '005.conf']) {
    backupRegular(path.join(backup, rel), 'Missing refresh backup: ' + rel);
  }
  for (const rel of ['core-old', 'online-old']) {
    let stat;
    try { stat = fs.lstatSync(path.join(backup, rel)); } catch { fail('Missing refresh backup: ' + rel); }
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail('Invalid refresh backup: ' + rel);
  }
  return manifest;
}
function rollbackRefresh(ctx, backup) {
  if (ctx.uid !== 0) fail('Root required');
  if (typeof backup !== 'string' || !backup) fail('Unexpected refresh backup path');
  const root = path.resolve(backup);
  if (path.dirname(root) !== path.resolve(ctx.backupRoot)) fail('Unexpected refresh backup path');
  if (!/^hm005-refresh-[A-Za-z0-9]+$/.test(path.basename(root))) fail('Unexpected refresh backup path');
  let rootStat;
  try { rootStat = fs.lstatSync(root); } catch { fail('Refresh backup manifest missing or unreadable: ' + root); }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) fail('Invalid refresh backup directory: ' + root);
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')); }
  catch { fail('Refresh backup manifest missing or unreadable: ' + root); }
  validateManifest(ctx, root, manifest);
  return restoreState(ctx, root, manifest);
}
function runRefresh(ctx, options = {}) {
  const packageDir = path.resolve(options.packageDir || '');
  const info = validateRefresh(ctx, packageDir, options.onlineDir || null);
  const sql = refreshSql();
  let locked = false;
  try {
    fs.mkdirSync(ctx.paths.lock, { mode: 0o700 });
    locked = true;
  } catch (error) {
    if (error.code === 'EEXIST') fail('Another HM 005 refresh is running');
    fail('Cannot create refresh lock: ' + error.message);
  }
  let backup = null, stageCore = null, stageOnline = null, changed = false, state = null;
  try {
    for (const unit of [...SERVICES, 'wip-api-hm']) {
      ctx.run('systemctl', ['is-active', '--quiet', unit]);
    }
    backup = fs.mkdtempSync(path.join(ctx.backupRoot, 'hm005-refresh-'));
    try { fs.chmodSync(backup, 0o700); } catch {}
    state = backupFiles(backup, info, ctx);
    ctx.run('runuser', ['-u', 'postgres', '--', 'psql', '-Xq', '-v', 'ON_ERROR_STOP=1', '-1', '-f', '-', 'wip_hm'], { input: sql });
    const suffix = process.pid + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    stageCore = ctx.paths.core + '.next-' + suffix;
    stageOnline = info.onlineDir + '.next-' + suffix;
    fs.cpSync(path.join(packageDir, 'core'), stageCore, { recursive: true, preserveTimestamps: true });
    fs.cpSync(info.onlineDir, stageOnline, { recursive: true, preserveTimestamps: true });
    overlayTree(path.join(packageDir, 'online'), stageOnline);
    changed = true;
    ctx.run('systemctl', ['stop', ...SERVICES]);
    fs.renameSync(ctx.paths.core, path.join(backup, 'core-old'));
    try {
      fs.renameSync(stageCore, ctx.paths.core);
      stageCore = null;
    } catch (error) {
      fs.renameSync(path.join(backup, 'core-old'), ctx.paths.core);
      throw error;
    }
    ctx.run('chown', ['-R', 'root:hm_arena', ctx.paths.core]);
    ctx.run('chmod', ['-R', 'u=rwX,g=rX,o=', ctx.paths.core]);
    fs.renameSync(info.onlineDir, path.join(backup, 'online-old'));
    try {
      fs.renameSync(stageOnline, info.onlineDir);
      stageOnline = null;
    } catch (error) {
      fs.renameSync(path.join(backup, 'online-old'), info.onlineDir);
      throw error;
    }
    try { fs.chmodSync(info.onlineDir, 0o755); } catch {}
    for (const item of state.analytics) {
      writeFileAtomic(path.join(info.accountsDir, item.name),
        fs.readFileSync(path.join(packageDir, item.name)), 0o644);
    }
    writeFileAtomic(path.join(info.adminDir, 'admin.js'),
      fs.readFileSync(path.join(packageDir, 'admin.js')), 0o644);
    writeFileAtomic(ctx.paths.dropin, fs.readFileSync(path.join(packageDir, 'service.conf')), 0o644);
    ctx.run('systemctl', ['daemon-reload']);
    ctx.run('systemctl', ['start', ...SERVICES]);
    ctx.run('runuser', [
      '-u', 'hm_arena', '--', 'env', 'NODE_PATH=' + ctx.paths.accountsNodeModules, ctx.paths.node,
      '-e', "require('./server/accounts/hm-live.cjs')"
    ], { cwd: ctx.paths.core });
    verifyWeb(ctx);
    fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
    return { backup, onlineDir: info.onlineDir, analyticsDir: info.analyticsDir };
  } catch (error) {
    for (const dir of [stageCore, stageOnline]) {
      if (dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
    }
    if (changed && state) {
      let rollbackError = null;
      try { restoreState(ctx, backup, state); } catch (rolled) { rollbackError = rolled.message; }
      if (rollbackError) fail('HM 005 refresh failed: ' + error.message + '; ' + rollbackError);
      fail('HM 005 refresh failed and was rolled back (backup ' + backup + '): ' + error.message);
    }
    if (backup) { try { fs.rmSync(backup, { recursive: true, force: true }); } catch {} }
    fail('HM 005 refresh failed before changes: ' + error.message);
  } finally {
    for (const dir of [stageCore, stageOnline]) {
      if (dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
    }
    if (locked) { try { fs.rmdirSync(ctx.paths.lock); } catch {} }
  }
}
function parseArgs(argv) {
  if (argv[0] === '--rollback' && argv.length === 2 && !argv[1].startsWith('-')) return { rollback: argv[1] };
  if (argv.length < 1 || argv.length > 2 || argv[0].startsWith('-')) {
    fail('Usage: node ops/hm005/refresh.cjs <package-dir> [online-dir] | --rollback /root/hm005-refresh-XXXXXX');
  }
  return { packageDir: argv[0], onlineDir: argv[1] || null };
}
function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    const ctx = createContext();
    if (args.rollback) {
      const result = rollbackRefresh(ctx, args.rollback);
      console.log('HM 005 REFRESH ROLLED BACK', result.backup);
    } else {
      const result = runRefresh(ctx, { packageDir: args.packageDir, onlineDir: args.onlineDir });
      console.log('HM 005 REFRESH OK', result.onlineDir);
      console.log('HM 005 REFRESH BACKUP', result.backup);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  DEFAULT_PATHS, createContext, locateOnline, validateRefresh, validateManifest,
  runRefresh, rollbackRefresh, refreshSql, verifyWeb
};
if (require.main === module) main();
