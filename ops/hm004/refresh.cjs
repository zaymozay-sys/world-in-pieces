'use strict';
// Safe refresh of the analytics files deployed by HM 004 on an already installed contour.
// Usage (root): node ops/hm004/refresh.cjs
//              node ops/hm004/refresh.cjs --rollback /root/hm004-refresh-XXXXXX
// It updates only the existing HM 004 assets (admin panel, analytics modules and the sync helper)
// from this checkout, backing up every replaced file. No database, schema or systemd unit changes.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const DEFAULT_PATHS = {
  analyticsCurrent: '/opt/hm-analytics/current',
  sync: '/usr/local/sbin/hm004-sync',
  lock: '/run/hm-deploy.lock'
};
const SERVICE = 'hm-analytics';

function fail(message) { throw Error(message); }
function validAbsolute(file) {
  return typeof file === 'string' && path.isAbsolute(file) && !file.split(/[\\/]/).includes('..');
}
function defaultRun(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { encoding: 'utf8', cwd: options.cwd, maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim().split(/\r?\n/).slice(-6).join(' | ');
    throw Error(cmd + ' failed' + (detail ? ': ' + detail : ''));
  }
  return (result.stdout || '').trim();
}
function createContext(overrides = {}) {
  const paths = { ...DEFAULT_PATHS, ...(overrides.paths || {}) };
  const backupRoot = overrides.backupRoot || '/root';
  return {
    uid: typeof process.getuid === 'function' ? process.getuid() : 0,
    run: defaultRun,
    log: (...args) => console.log(...args),
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    ...overrides,
    paths,
    backupRoot
  };
}
function regularFile(file, label) {
  let stat;
  try { stat = fs.lstatSync(file); } catch { fail(label + ' missing: ' + file); }
  if (stat.isSymbolicLink() || !stat.isFile()) fail(label + ' must be a regular file: ' + file);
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
function resolveAnalytics(ctx) {
  let dir;
  try { dir = fs.realpathSync(ctx.paths.analyticsCurrent); }
  catch { fail('HM analytics target missing: ' + ctx.paths.analyticsCurrent); }
  for (const rel of ['admin-analytics', 'server/accounts']) {
    let stat;
    try { stat = fs.lstatSync(path.join(dir, rel)); } catch { fail('HM analytics directory missing: ' + path.join(dir, rel)); }
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail('Invalid HM analytics directory: ' + path.join(dir, rel));
  }
  return dir;
}
function validateRefresh(ctx) {
  if (ctx.uid !== 0) fail('Root required');
  const analyticsDir = resolveAnalytics(ctx);
  const accountsDir = path.join(analyticsDir, 'server', 'accounts');
  const adminDir = path.join(analyticsDir, 'admin-analytics');
  const sourceDir = ctx.sourceDir || __dirname;
  regularFile(path.join(sourceDir, 'admin.js'), 'Source admin.js');
  regularFile(path.join(sourceDir, 'sync.sh'), 'Source sync.sh');
  const names = fs.readdirSync(sourceDir)
    .filter(name => /^hm-analytics-.*\.cjs$/.test(name)).sort();
  if (!names.length) fail('No HM analytics modules in deployment source: ' + sourceDir);
  for (const name of names) {
    regularFile(path.join(sourceDir, name), 'Source analytics module');
    regularFile(path.join(accountsDir, name), 'Installed analytics module');
  }
  regularFile(path.join(adminDir, 'admin.js'), 'Installed admin panel');
  regularFile(ctx.paths.sync, 'Installed HM 004 sync helper');
  return {
    analyticsDir, accountsDir, adminDir, sourceDir, names,
    adminTarget: path.join(adminDir, 'admin.js'), syncTarget: ctx.paths.sync
  };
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
function backupFiles(backup, info) {
  const root = path.join(backup, 'analytics');
  fs.mkdirSync(root, { recursive: true });
  const analytics = info.names.map(name => {
    const target = path.join(info.accountsDir, name);
    const mode = fs.statSync(target).mode & 0o777;
    fs.copyFileSync(target, path.join(root, name));
    try { fs.chmodSync(path.join(root, name), mode); } catch {}
    return { name, mode };
  });
  const adminMode = fs.statSync(info.adminTarget).mode & 0o777;
  fs.copyFileSync(info.adminTarget, path.join(backup, 'admin.js'));
  try { fs.chmodSync(path.join(backup, 'admin.js'), adminMode); } catch {}
  const syncMode = fs.statSync(info.syncTarget).mode & 0o777;
  fs.copyFileSync(info.syncTarget, path.join(backup, 'sync.sh'));
  try { fs.chmodSync(path.join(backup, 'sync.sh'), syncMode); } catch {}
  return {
    version: 1,
    analyticsDir: info.analyticsDir,
    analytics,
    admin: { mode: adminMode },
    sync: { path: info.syncTarget, mode: syncMode }
  };
}
function verifyAnalytics(ctx) {
  const code = ctx.run('curl', ['--retry', '10', '--retry-connrefused', '--retry-delay', '2',
    '-sS', '--max-time', '5', '-o', '/dev/null', '-w', '%{http_code}',
    '-H', 'Host: admin.wipgame.ru', 'http://127.0.0.1:18145/api/analytics/summary'
  ]);
  if (code !== '403') fail('Expected 403 from admin analytics, got ' + code);
}
function restoreState(ctx, backup, state) {
  const errors = [];
  const attempt = (label, fn) => { try { fn(); } catch (error) { errors.push(label + ': ' + error.message); } };
  const analyticsDir = state.analyticsDir;
  const accountsDir = path.join(analyticsDir, 'server', 'accounts');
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
    writeFileAtomic(path.join(analyticsDir, 'admin-analytics', 'admin.js'), fs.readFileSync(saved), state.admin.mode);
  });
  attempt('restore sync helper', () => {
    const saved = path.join(backup, 'sync.sh');
    if (!fs.existsSync(saved)) fail('Missing sync helper backup');
    writeFileAtomic(state.sync.path, fs.readFileSync(saved), state.sync.mode);
  });
  attempt('restart hm-analytics', () => ctx.run('systemctl', ['restart', SERVICE]));
  if (errors.length) fail('Rollback incomplete (' + backup + '): ' + errors.join(' | '));
  return { backup };
}
function validateManifest(ctx, backup, manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)
    || manifest.version !== 1 || !validAbsolute(manifest.analyticsDir)
    || !Array.isArray(manifest.analytics) || !manifest.analytics.length
    || !manifest.admin || typeof manifest.admin !== 'object' || Array.isArray(manifest.admin)
    || !manifest.sync || typeof manifest.sync !== 'object' || Array.isArray(manifest.sync)
    || manifest.sync.path !== ctx.paths.sync) {
    fail('Invalid refresh manifest');
  }
  let current;
  try { current = fs.realpathSync(ctx.paths.analyticsCurrent); } catch { fail('HM analytics target missing'); }
  if (path.resolve(manifest.analyticsDir) !== current) fail('HM analytics target changed since refresh');
  if (!validMode(manifest.admin.mode) || !validMode(manifest.sync.mode)) fail('Invalid refresh manifest');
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
  for (const rel of ['admin.js', 'sync.sh']) {
    backupRegular(path.join(backup, rel), 'Missing refresh backup: ' + rel);
  }
  return manifest;
}
function rollbackRefresh(ctx, backup) {
  if (ctx.uid !== 0) fail('Root required');
  if (typeof backup !== 'string' || !backup) fail('Unexpected refresh backup path');
  const root = path.resolve(backup);
  if (path.dirname(root) !== path.resolve(ctx.backupRoot)) fail('Unexpected refresh backup path');
  if (!/^hm004-refresh-[A-Za-z0-9]+$/.test(path.basename(root))) fail('Unexpected refresh backup path');
  let rootStat;
  try { rootStat = fs.lstatSync(root); } catch { fail('Refresh backup manifest missing or unreadable: ' + root); }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) fail('Invalid refresh backup directory: ' + root);
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')); }
  catch { fail('Refresh backup manifest missing or unreadable: ' + root); }
  validateManifest(ctx, root, manifest);
  return restoreState(ctx, root, manifest);
}
function runRefresh(ctx) {
  const info = validateRefresh(ctx);
  let locked = false;
  try {
    fs.mkdirSync(ctx.paths.lock, { mode: 0o700 });
    locked = true;
  } catch (error) {
    if (error.code === 'EEXIST') fail('Another HM 004 refresh is running');
    fail('Cannot create refresh lock: ' + error.message);
  }
  let backup = null, changed = false, state = null;
  try {
    ctx.run('systemctl', ['is-active', '--quiet', SERVICE]);
    backup = fs.mkdtempSync(path.join(ctx.backupRoot, 'hm004-refresh-'));
    try { fs.chmodSync(backup, 0o700); } catch {}
    state = backupFiles(backup, info);
    changed = true;
    for (const item of state.analytics) {
      writeFileAtomic(path.join(info.accountsDir, item.name),
        fs.readFileSync(path.join(info.sourceDir, item.name)), 0o644);
    }
    writeFileAtomic(info.adminTarget, fs.readFileSync(path.join(info.sourceDir, 'admin.js')), 0o644);
    writeFileAtomic(info.syncTarget, fs.readFileSync(path.join(info.sourceDir, 'sync.sh')), 0o700);
    ctx.run('systemctl', ['restart', SERVICE]);
    verifyAnalytics(ctx);
    fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
    return { backup, analyticsDir: info.analyticsDir };
  } catch (error) {
    if (changed && state) {
      let rollbackError = null;
      try { restoreState(ctx, backup, state); }
      catch (rolled) { rollbackError = rolled.message; }
      if (rollbackError) fail('HM 004 refresh failed: ' + error.message + '; ' + rollbackError);
      fail('HM 004 refresh failed and was rolled back (backup ' + backup + '): ' + error.message);
    }
    if (backup) { try { fs.rmSync(backup, { recursive: true, force: true }); } catch {} }
    fail('HM 004 refresh failed before changes: ' + error.message);
  } finally {
    if (locked) { try { fs.rmdirSync(ctx.paths.lock); } catch {} }
  }
}
function parseArgs(argv) {
  if (argv[0] === '--rollback' && argv.length === 2 && !argv[1].startsWith('-')) return { rollback: argv[1] };
  if (argv.length !== 0) fail('Usage: node ops/hm004/refresh.cjs | --rollback /root/hm004-refresh-XXXXXX');
  return {};
}
function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    const ctx = createContext();
    if (args.rollback) {
      const result = rollbackRefresh(ctx, args.rollback);
      console.log('HM 004 REFRESH ROLLED BACK', result.backup);
    } else {
      const result = runRefresh(ctx);
      console.log('HM 004 REFRESH OK', result.analyticsDir);
      console.log('HM 004 REFRESH BACKUP', result.backup);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  DEFAULT_PATHS, createContext, validateRefresh, runRefresh, rollbackRefresh, verifyAnalytics
};
if (require.main === module) main();
