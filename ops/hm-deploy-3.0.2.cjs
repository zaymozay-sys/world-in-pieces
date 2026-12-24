'use strict';
// Cumulative, resumable 3.0.2 deployment for an existing HM 003A VPS contour.
// Usage (root): node ops/hm-deploy-3.0.2.cjs check|install [online-dir]
// Built from the verified 004, 005 and shared wip_auth installers. Each installer keeps its own
// database/file backup; this wrapper orders the stages, verifies the result and rolls back every
// completed stage in reverse order when a later stage or the final verification fails.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const ONLINE_ROOTS = ['/opt', '/srv', '/var/www'];
const DEFAULT_PATHS = {
  node: '/opt/wip-runtime/node24/bin/node',
  accountsApp: '/opt/wip-accounts-1',
  hm005Dir: '/opt/hm005',
  hm004Conf: '/etc/systemd/system/hm-analytics.service.d/004.conf',
  hm004Sync: '/usr/local/sbin/hm004-sync',
  hm004Timer: '/etc/systemd/system/hm004-sync.timer',
  hm004Service: '/etc/systemd/system/hm004-sync.service',
  hm005Conf: '/etc/systemd/system/wip-hm-network.service.d/005.conf',
  hmAnalyticsCurrent: '/opt/hm-analytics/current'
};
const PACKAGE_FILES = [
  'install.sh', 'rollback.sh', 'service.conf', 'admin.js',
  'hm-analytics-http.cjs', 'hm-analytics-summary.cjs',
  'online/arena.html', 'online/hm-account-client.js', 'online/hm-online-account.js',
  'core/server/accounts/hm-live.cjs'
];

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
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
function defaultRun(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    encoding: 'utf8', cwd: options.cwd, env: options.env, maxBuffer: 64 * 1024 * 1024
  });
  if (result.error) throw result.error;
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim().split(/\r?\n/).slice(-6).join(' | ');
    throw Error(cmd + ' failed' + (detail ? ': ' + detail : ''));
  }
  return (result.stdout || '').trim();
}
function defaultBuildPackage(ctx, out) {
  ctx.runCommand(ctx.paths.node, [path.join(ctx.repo, 'ops/hm005/package.cjs'), ctx.repo, out], { cwd: ctx.repo });
  for (const rel of PACKAGE_FILES) {
    if (!ctx.exists(path.join(out, rel))) throw Error('Incomplete 005 package: missing ' + rel);
  }
}
function defaultVerify() {
  require('./online-accounts-install.cjs').verifyHttp();
  function curl(args) {
    const result = spawnSync('curl', args, { encoding: 'utf8' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error('curl failed: ' + (result.stderr || '').trim());
    return (result.stdout || '').trim();
  }
  const campaign = curl([
    '--resolve', 'wipgame.ru:443:127.0.0.1', '-sS', '-o', '/dev/null', '-w', '%{http_code}',
    '--max-time', '15', 'https://wipgame.ru/qa/hm/campaign'
  ]);
  if (campaign !== '410') throw Error('Expected 410 from /qa/hm/campaign, got ' + campaign);
  const admin = curl([
    '-sS', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '5',
    '-H', 'Host: admin.wipgame.ru', 'http://127.0.0.1:18145/api/analytics/online'
  ]);
  if (admin !== '403') throw Error('Expected 403 from admin analytics, got ' + admin);
}
function createContext(overrides = {}) {
  const paths = { ...DEFAULT_PATHS, ...(overrides.paths || {}) };
  const onlineRoots = overrides.onlineRoots || ONLINE_ROOTS;
  const ctx = {
    repo: REPO,
    paths,
    onlineRoots,
    backupRoot: '/root',
    uid: typeof process.getuid === 'function' ? process.getuid() : 0,
    exists: file => fs.existsSync(file),
    read: file => fs.readFileSync(file, 'utf8'),
    readdir: dir => fs.readdirSync(dir, { withFileTypes: true }),
    realpath: file => fs.realpathSync(file),
    mkdtemp: prefix => fs.mkdtempSync(prefix),
    rm: target => fs.rmSync(target, { recursive: true, force: true }),
    log: (...args) => console.log(...args),
    runCommand: defaultRun,
    buildPackage: null,
    verify: null,
    ...overrides
  };
  ctx.paths = paths;
  ctx.onlineRoots = onlineRoots;
  if (!ctx.buildPackage) ctx.buildPackage = out => defaultBuildPackage(ctx, out);
  if (!ctx.verify) ctx.verify = () => defaultVerify();
  return ctx;
}

function validateOnlineDir(ctx, dir, explicit) {
  const resolved = path.resolve(dir);
  let real;
  try { real = ctx.realpath(resolved); }
  catch { throw Error((explicit ? 'Online directory not found: ' : 'Online directory disappeared: ') + dir); }
  if (!withinRoots(real, ctx.onlineRoots)) throw Error('Unexpected /online/ path: ' + real);
  for (const name of ['campaign.js', 'battle.js', 'arena.html', 'game.js']) {
    if (!ctx.exists(path.join(real, name))) throw Error('Missing /online/ file: ' + name + ' in ' + real);
  }
  if (!ctx.read(path.join(real, 'campaign.js')).includes('HMCampaignStorage')) {
    throw Error('Not an HM online directory: ' + real);
  }
  return real;
}
function locateOnline(ctx, arg) {
  if (arg) return validateOnlineDir(ctx, path.resolve(arg), true);
  const candidates = new Set();
  for (const root of ctx.onlineRoots) {
    const walk = dir => {
      let entries;
      try { entries = ctx.readdir(dir); } catch { return; }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) { walk(full); continue; }
        if (!entry.isFile() || entry.name !== 'campaign.js') continue;
        const folder = path.dirname(full);
        try {
          if (['battle.js', 'arena.html', 'game.js'].every(name => ctx.exists(path.join(folder, name)))
            && ctx.read(full).includes('HMCampaignStorage')) {
            const real = ctx.realpath(folder);
            if (withinRoots(real, ctx.onlineRoots)) candidates.add(real);
          }
        } catch {}
      }
    };
    walk(root);
  }
  const found = [...candidates];
  if (found.length !== 1) {
    throw Error('Specify the /online/ directory first or as the second argument; found ' + found.length
      + (found.length ? ' (' + found.join(', ') + ')' : ''));
  }
  return validateOnlineDir(ctx, found[0], true);
}
function detectState(ctx) {
  const p = ctx.paths;
  const markers004 = {
    '004.conf': p.hm004Conf,
    'hm004-sync': p.hm004Sync,
    'hm004-sync.timer': p.hm004Timer,
    'hm004-sync.service': p.hm004Service
  };
  const present004 = Object.entries(markers004).filter(([, file]) => ctx.exists(file)).map(([name]) => name);
  const hm004 = present004.length === Object.keys(markers004).length;
  if (present004.length && !hm004) {
    throw Error('Incomplete HM 004 installation markers (present: ' + present004.join(', ')
      + '). Restore or finish 004 manually before cumulative deployment.');
  }
  const dir005 = ctx.exists(p.hm005Dir);
  const conf005 = ctx.exists(p.hm005Conf);
  if (dir005 !== conf005) {
    throw Error('Incomplete HM 005 installation markers (' + p.hm005Dir + '=' + dir005
      + ', ' + p.hm005Conf + '=' + conf005 + '). Restore or finish 005 manually.');
  }
  const hm005 = dir005 && conf005;
  if (hm005 && !hm004) throw Error('HM 005 markers exist without HM 004; refusing cumulative deployment.');
  const accountsDir = ctx.exists(p.accountsApp);
  const accountsInstalled = ctx.exists(path.join(p.accountsApp, 'installed'));
  if (accountsDir && !accountsInstalled) {
    throw Error('Unexpected ' + p.accountsApp + ' without installed marker; restore its backup or remove it manually.');
  }
  return { hm004, hm005, accountsInstalled };
}
function planSteps(state) {
  const steps = [];
  steps.push(state.hm004 ? 'hm004-refresh' : 'hm004');
  steps.push(state.hm005 ? 'hm005-refresh' : 'hm005');
  steps.push('accounts');
  return steps;
}
function validatePreflight(ctx, onlineDir, state) {
  if (ctx.uid !== 0) throw Error('Root required');
  if (!ctx.exists(ctx.paths.node)) throw Error('Node runtime missing: ' + ctx.paths.node);
  for (const rel of [
    'ops/hm004/install.sh', 'ops/hm004/rollback.sh', 'ops/hm004/refresh.cjs',
    'ops/hm005/package.cjs', 'ops/hm005/install.sh', 'ops/hm005/rollback.sh',
    'ops/hm005/refresh.cjs', 'ops/hm005/refresh.sql',
    'ops/online-accounts-install.cjs'
  ]) {
    if (!ctx.exists(path.join(ctx.repo, rel))) throw Error('Missing deployment source: ' + rel);
  }
  if (!state.hm004 && !ctx.exists(ctx.paths.hmAnalyticsCurrent)) {
    throw Error('HM analytics 003A target is missing: ' + ctx.paths.hmAnalyticsCurrent);
  }
  if (!onlineDir) throw Error('Online directory is required');
}
function rollbackScript(ctx, kind, output) {
  const prefix = ctx.backupRoot.replace(/[\\/]+$/, '') + '/' + kind;
  const pattern = new RegExp(escapeRegExp(prefix) + '\\.[A-Za-z0-9]{8}/rollback\\.sh', 'g');
  const matches = [...new Set(String(output || '').match(pattern) || [])];
  if (matches.length !== 1) {
    throw Error('Cannot determine ' + kind + ' rollback script from installer output');
  }
  return matches[0];
}
function accountBackup(ctx, output) {
  const prefix = ctx.backupRoot.replace(/[\\/]+$/, '') + '/online-accounts-';
  const marker = 'ONLINE ACCOUNTS BACKUP ';
  const line = String(output || '').split(/\r?\n/).map(item => item.trim()).find(item => item.startsWith(marker));
  if (!line) throw Error('Accounts installer did not report its backup directory');
  const dir = line.slice(marker.length).trim();
  if (!new RegExp('^' + escapeRegExp(prefix) + '[A-Za-z0-9]+$').test(dir)) {
    throw Error('Unexpected accounts backup path: ' + dir);
  }
  return dir;
}
function backupPath(ctx, output, prefixName, marker, label) {
  const prefix = ctx.backupRoot.replace(/[\\/]+$/, '') + '/' + prefixName;
  const line = String(output || '').split(/\r?\n/).map(item => item.trim()).find(item => item.startsWith(marker));
  if (!line) throw Error(label + ' did not report its backup directory');
  const dir = line.slice(marker.length).trim();
  if (!new RegExp('^' + escapeRegExp(prefix) + '[A-Za-z0-9]+$').test(dir)) {
    throw Error('Unexpected ' + label + ' backup path: ' + dir);
  }
  return dir;
}
function hm004RefreshBackup(ctx, output) {
  return backupPath(ctx, output, 'hm004-refresh-', 'HM 004 REFRESH BACKUP ', 'HM 004 refresh');
}
function refreshBackup(ctx, output) {
  return backupPath(ctx, output, 'hm005-refresh-', 'HM 005 REFRESH BACKUP ', 'HM 005 refresh');
}
function rollbackCompleted(ctx, completed) {
  const errors = [];
  for (const item of [...completed].reverse()) {
    ctx.log('Rolling back ' + item.step + '...');
    try { item.rollback(); }
    catch (error) { errors.push(item.step + ': ' + error.message); }
  }
  return errors;
}
function deploy(ctx, options = {}) {
  const onlineDir = locateOnline(ctx, options.onlineDirArg || null);
  const state = detectState(ctx);
  validatePreflight(ctx, onlineDir, state);
  const steps = planSteps(state);
  if (options.checkOnly) return { state, steps, onlineDir };
  let tempRoot = null;
  let packageDir = null;
  const completed = [];
  try {
    if (steps.includes('hm005') || steps.includes('hm005-refresh')) {
      tempRoot = ctx.mkdtemp(path.join(options.tempRootDir || os.tmpdir(), 'hm302-'));
      packageDir = path.join(tempRoot, 'package');
      ctx.buildPackage(packageDir);
      for (const rel of PACKAGE_FILES) {
        if (!ctx.exists(path.join(packageDir, rel))) throw Error('Incomplete 005 package: missing ' + rel);
      }
    }
    for (const step of steps) {
      if (step === 'hm004') {
        const dir = path.join(ctx.repo, 'ops/hm004');
        const output = ctx.runCommand('bash', [path.join(dir, 'install.sh')], { cwd: dir });
        const script = rollbackScript(ctx, 'hm004', output);
        completed.push({
          step,
          rollback: () => ctx.runCommand('bash', [script], { cwd: '/' })
        });
      } else if (step === 'hm004-refresh') {
        const script = path.join(ctx.repo, 'ops/hm004/refresh.cjs');
        const output = ctx.runCommand(ctx.paths.node, [script], { cwd: ctx.repo });
        const backup = hm004RefreshBackup(ctx, output);
        completed.push({
          step,
          rollback: () => ctx.runCommand(ctx.paths.node, [script, '--rollback', backup], { cwd: ctx.repo })
        });
      } else if (step === 'hm005') {
        const output = ctx.runCommand('bash', [path.join(packageDir, 'install.sh'), onlineDir], { cwd: packageDir });
        const script = rollbackScript(ctx, 'hm005', output);
        completed.push({
          step,
          rollback: () => ctx.runCommand('bash', [script], { cwd: '/' })
        });
      } else if (step === 'hm005-refresh') {
        const script = path.join(ctx.repo, 'ops/hm005/refresh.cjs');
        const output = ctx.runCommand(ctx.paths.node, [script, packageDir, onlineDir], { cwd: ctx.repo });
        const backup = refreshBackup(ctx, output);
        completed.push({
          step,
          rollback: () => ctx.runCommand(ctx.paths.node, [script, '--rollback', backup], { cwd: ctx.repo })
        });
      } else if (step === 'accounts') {
        const script = path.join(ctx.repo, 'ops/online-accounts-install.cjs');
        const output = ctx.runCommand(ctx.paths.node, [script, onlineDir], { cwd: ctx.repo });
        const backup = accountBackup(ctx, output);
        completed.push({
          step,
          rollback: () => ctx.runCommand(ctx.paths.node, [script, '--rollback', backup], { cwd: ctx.repo })
        });
      } else {
        throw Error('Unknown deployment step: ' + step);
      }
    }
    ctx.verify({ state, steps, onlineDir });
    return { state, steps, onlineDir };
  } catch (error) {
    if (completed.length) {
      const errors = rollbackCompleted(ctx, completed);
      const detail = errors.length
        ? '; rollback errors: ' + errors.join(' | ')
        : '; rolled back: ' + completed.map(item => item.step).reverse().join(', ');
      throw Error(error.message + detail);
    }
    throw error;
  } finally {
    if (tempRoot) { try { ctx.rm(tempRoot); } catch {} }
  }
}
function parseArgs(argv) {
  if (argv.length < 1 || argv.length > 2 || !['check', 'install'].includes(argv[0])
    || (argv[1] && argv[1].startsWith('-'))) {
    throw Error('Usage: node ops/hm-deploy-3.0.2.cjs check|install [online-dir]');
  }
  return { action: argv[0], onlineDirArg: argv[1] || null };
}
function main() {
  try {
    const { action, onlineDirArg } = parseArgs(process.argv.slice(2));
    const ctx = createContext();
    const result = deploy(ctx, { onlineDirArg, checkOnly: action === 'check' });
    if (action === 'check') {
      console.log('HM 3.0.2 deployment check');
      console.log('online:', result.onlineDir);
      console.log('installed: hm004=' + (result.state.hm004 ? 'yes' : 'no')
        + ' hm005=' + (result.state.hm005 ? 'yes' : 'no')
        + ' accounts=' + (result.state.accountsInstalled ? 'yes' : 'no'));
      console.log('plan:', result.steps.join(' '));
    } else {
      console.log('HM 3.0.2 deployment OK:', result.steps.join(' -> '), result.onlineDir);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  DEFAULT_PATHS, ONLINE_ROOTS, createContext, locateOnline, detectState, planSteps,
  validatePreflight, rollbackScript, accountBackup, hm004RefreshBackup, refreshBackup, deploy, defaultVerify
};
if (require.main === module) main();
