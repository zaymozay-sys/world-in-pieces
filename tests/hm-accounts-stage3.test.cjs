'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const accountClient = require('../js/hm-account-client.js');
const cloud = require('../server/accounts/cloud.cjs');
const createAPI = require('../server/accounts/api.cjs');

const tokenA = 'a'.repeat(64);
const tokenB = 'b'.repeat(64);
const accountA = '11111111-1111-1111-1111-111111111111';
const accountB = '22222222-2222-2222-2222-222222222222';

function hmProfile(name, xp, wins) {
  return { name, gender: 'm', faction: 'human', xp, wins, coins: 10, items: [], loadout: {} };
}

function fakeCloudPool(game = 'hm') {
  const role = 'wip_' + game;
  const saves = new Map();
  let clock = 0;
  const pool = {
    async query(sql, params = []) {
      if (sql.includes('SELECT current_user AS role,current_database() AS db')) {
        return { rows: [{ role, db: role }] };
      }
      if (sql === 'SELECT cloud_v1.save($1,$2,$3::jsonb) AS rev') {
        const [uid, expected, json] = params;
        const list = saves.get(uid) || [];
        const latest = list.reduce((max, item) => Math.max(max, item.revision), 0);
        if (expected !== latest) {
          const error = Error('revision_conflict');
          error.code = 'P0001';
          throw error;
        }
        const revision = latest + 1;
        list.push({
          revision,
          payload: JSON.parse(json),
          saved_at: new Date(Date.UTC(2026, 11, 24, 10, 0, ++clock)).toISOString()
        });
        saves.set(uid, list.filter(item => item.revision > revision - 5));
        return { rows: [{ rev: revision }] };
      }
      if (sql.includes('SELECT revision,saved_at,payload FROM cloud_v1.saves')) {
        const [uid, rev] = params;
        const list = (saves.get(uid) || []).filter(item => rev === null || rev === undefined || item.revision === Number(rev));
        if (!list.length) return { rows: [] };
        const row = list.reduce((best, item) => item.revision > best.revision ? item : best);
        return { rows: [{ revision: String(row.revision), saved_at: row.saved_at, payload: row.payload }] };
      }
      if (sql.includes("payload->>'name' AS name")) {
        const [uid] = params;
        return {
          rows: (saves.get(uid) || []).slice().sort((a, b) => b.revision - a.revision).map(item => ({
            revision: String(item.revision),
            saved_at: item.saved_at,
            name: item.payload.name,
            xp: item.payload.xp,
            wins: item.payload.wins
          }))
        };
      }
      throw Error('unexpected SQL: ' + sql);
    }
  };
  return { pool, saves };
}

test('shared account client validates and calls revision history/restore endpoints', async () => {
  assert.match(accountClient.mapError({ code: 'revision_conflict' }), /уже изменилось/);
  assert.match(accountClient.mapError({ code: 'missing_revision' }), /не найдено/);
  assert.match(accountClient.mapError({ code: 'invalid_revision' }), /более ранняя ревизия/);
  assert.match(accountClient.mapError({ code: 'account_changed' }), /Аккаунт изменился/);
  assert.match(accountClient.mapError({ code: 'invalid_profile' }), /отклонил данные/);
  assert.match(accountClient.mapError({ code: 'battle_in_progress' }), /Бой ещё не завершён/);

  const calls = [];
  const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const client = accountClient.create({
    fetcher: async (url, init) => {
      calls.push([url, init]);
      if (url === '/api/v1/history') return response({ account: 'acct', history: [] });
      if (url === '/api/v1/history/2') return response({ account: 'acct', save: { revision: 2, profile: {} } });
      if (url === '/api/v1/restore') return response({ account: 'acct', revision: 4 });
      throw Error('unexpected fetch: ' + url);
    }
  });
  assert.deepEqual(await client.history(), { account: 'acct', history: [] });
  assert.equal((await client.version(2)).save.revision, 2);
  assert.equal(calls[1][0], '/api/v1/history/2');
  for (const bad of [0, -1, 1.5, '2', null, undefined]) {
    assert.throws(() => client.version(bad), error => error.code === 'invalid_revision');
    assert.throws(() => client.restore('acct', bad, 1), error => error.code === 'invalid_revision');
    assert.throws(() => client.restore('acct', 3, bad), error => error.code === 'invalid_revision');
  }
  assert.throws(() => client.restore('acct', 2, 2), error => error.code === 'invalid_revision');
  assert.throws(() => client.restore('acct', 2, 3), error => error.code === 'invalid_revision');
  assert.throws(() => client.restore('', 2, 1), /configuration/);
  assert.equal(calls.filter(call => call[0] === '/api/v1/restore').length, 0);

  assert.deepEqual(await client.restore('acct', 3, 1), { account: 'acct', revision: 4 });
  const [url, init] = calls.at(-1);
  assert.equal(url, '/api/v1/restore');
  assert.equal(init.method, 'POST');
  assert.equal(init.credentials, 'same-origin');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(init.body), { account: 'acct', expected: 3, source: 1 });
});

test('cloud store restores an old revision as a new revision without losing latest history', async () => {
  const { pool, saves } = fakeCloudPool();
  const identify = async (token, game) => game === 'hm'
    ? (token === 'a' ? accountA : token === 'b' ? accountB : null)
    : null;
  const store = await cloud(pool, 'hm', identify);
  assert.equal(await store.latest('a'), null);
  const p1 = hmProfile('Первый', 10, 1);
  const p2 = hmProfile('Второй', 20, 2);
  const p3 = hmProfile('Третий', 30, 3);
  assert.equal(await store.save('a', 0, p1), 1);
  assert.equal(await store.save('a', 1, p2), 2);
  assert.equal(await store.save('a', 2, p3), 3);

  assert.equal((await store.latest('a')).profile.name, 'Третий');
  assert.equal((await store.version('a', 2)).profile.xp, 20);
  assert.equal(await store.version('a', 99), null);
  assert.equal(await store.latest('b'), null);
  assert.equal(await store.version('b', 1), null);
  assert.deepEqual((await store.history('a')).map(item => [item.revision, item.name, item.xp, item.wins]), [
    [3, 'Третий', 30, 3], [2, 'Второй', 20, 2], [1, 'Первый', 10, 1]
  ]);

  await assert.rejects(() => store.restore('a', 3, 3), /invalid_revision/);
  await assert.rejects(() => store.restore('a', 100, 99), /missing_revision/);
  await assert.rejects(() => store.restore('a', 2, 1), /revision_conflict/);
  assert.equal((await store.history('a')).length, 3);
  await assert.rejects(() => store.save('a', 3, { name: 'Сломанный' }), /invalid_profile/);
  await assert.rejects(() => store.save('a', 3, { ...p3, battle: true }), /battle_in_progress/);
  const proto = JSON.parse('{"name":"Прото","xp":1,"coins":1,"items":[],"loadout":{},"__proto__":{"polluted":true}}');
  await assert.rejects(() => store.save('a', 3, proto), /invalid_key/);
  assert.equal(saves.get(accountA).length, 3);

  assert.equal(await store.restore('a', 3, 1), 4);
  const latest = await store.latest('a');
  assert.equal(latest.revision, 4);
  assert.deepEqual(latest.profile, p1);
  assert.deepEqual((await store.history('a')).map(item => item.revision), [4, 3, 2, 1]);
  assert.equal((await store.version('a', 3)).profile.name, 'Третий');

  assert.equal(await store.save('b', 0, hmProfile('Другой', 5, 0)), 1);
  assert.equal((await store.latest('b')).profile.name, 'Другой');
  assert.equal((await store.latest('a')).profile.name, 'Первый');
});

test('HTTP API exposes history and guarded restore with stale-conflict reporting', async () => {
  const { pool, saves } = fakeCloudPool();
  saves.set(accountA, [
    { revision: 1, payload: hmProfile('Первый', 10, 1), saved_at: '2026-12-24T10:01:00.000Z' },
    { revision: 2, payload: hmProfile('Второй', 20, 2), saved_at: '2026-12-24T10:02:00.000Z' },
    { revision: 3, payload: hmProfile('Третий', 30, 3), saved_at: '2026-12-24T10:03:00.000Z' }
  ]);
  const sessions = {
    identify: async (token, game) => game !== 'hm' ? null : token === tokenA ? accountA : token === tokenB ? accountB : null
  };
  const handler = await createAPI(pool, 'hm', sessions);
  const server = http.createServer((req, res) => handler(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const host = 'http://127.0.0.1:' + server.address().port;
  const origin = 'https://wipgame.ru';
  const request = (pathname, { method = 'GET', token = tokenA, body, headers = {} } = {}) => fetch(host + pathname, {
    method,
    headers: {
      origin,
      ...(token ? { cookie: '__Host-wip=' + token } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  try {
    assert.equal((await request('/api/v1/save', { token: null })).status, 401);

    const history = await request('/api/v1/history');
    assert.equal(history.status, 200);
    assert.deepEqual(await history.json(), {
      account: accountA,
      history: [
        { revision: 3, savedAt: '2026-12-24T10:03:00.000Z', name: 'Третий', xp: 30, wins: 3 },
        { revision: 2, savedAt: '2026-12-24T10:02:00.000Z', name: 'Второй', xp: 20, wins: 2 },
        { revision: 1, savedAt: '2026-12-24T10:01:00.000Z', name: 'Первый', xp: 10, wins: 1 }
      ]
    });

    const old = await request('/api/v1/history/1');
    assert.equal(old.status, 200);
    assert.deepEqual(await old.json(), {
      account: accountA,
      save: { revision: 1, savedAt: '2026-12-24T10:01:00.000Z', profile: hmProfile('Первый', 10, 1) }
    });
    const missingVersion = await request('/api/v1/history/99');
    assert.equal(missingVersion.status, 404);
    assert.deepEqual(await missingVersion.json(), { error: 'missing_revision' });

    const badOrigin = await request('/api/v1/restore', {
      method: 'POST', headers: { origin: 'https://evil.invalid' }, body: { account: accountA, expected: 3, source: 1 }
    });
    assert.equal(badOrigin.status, 403);
    assert.deepEqual(await badOrigin.json(), { error: 'origin' });

    const wrongType = await request('/api/v1/restore', {
      method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: { account: accountA, expected: 3, source: 1 }
    });
    assert.equal(wrongType.status, 415);

    const changed = await request('/api/v1/restore', {
      method: 'POST', body: { account: accountB, expected: 3, source: 1 }
    });
    assert.equal(changed.status, 403);
    assert.deepEqual(await changed.json(), { error: 'account_changed' });

    const notOlder = await request('/api/v1/restore', {
      method: 'POST', body: { account: accountA, expected: 3, source: 3 }
    });
    assert.equal(notOlder.status, 400);
    assert.deepEqual(await notOlder.json(), { error: 'invalid_revision' });

    const missingSource = await request('/api/v1/restore', {
      method: 'POST', body: { account: accountA, expected: 100, source: 99 }
    });
    assert.equal(missingSource.status, 404);
    assert.deepEqual(await missingSource.json(), { error: 'missing_revision' });

    const restored = await request('/api/v1/restore', {
      method: 'POST', body: { account: accountA, expected: 3, source: 1 }
    });
    assert.equal(restored.status, 200);
    assert.deepEqual(await restored.json(), { account: accountA, revision: 4 });

    const save = await request('/api/v1/save');
    assert.equal(save.status, 200);
    const saveBody = await save.json();
    assert.equal(saveBody.account, accountA);
    assert.equal(saveBody.save.revision, 4);
    assert.deepEqual(saveBody.save.profile, hmProfile('Первый', 10, 1));
    const historyAfter = await (await request('/api/v1/history')).json();
    assert.deepEqual(historyAfter.history.map(item => item.revision), [4, 3, 2, 1]);

    const stale = await request('/api/v1/restore', {
      method: 'POST', body: { account: accountA, expected: 3, source: 2 }
    });
    assert.equal(stale.status, 409);
    assert.deepEqual(await stale.json(), { error: 'revision_conflict' });

    const other = await request('/api/v1/save', { token: tokenB });
    assert.equal(other.status, 200);
    assert.deepEqual(await other.json(), { account: accountB, save: null });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parent = null;
    this._text = '';
    this._connected = false;
    this.attributes = {};
    this.listeners = {};
    this.style = { cssText: '' };
    this.hidden = false;
    this.disabled = false;
    this.id = '';
    this.type = '';
    this.onclick = null;
    this.onsubmit = null;
  }
  get textContent() {
    return this._text + this.children.map(child => child.textContent).join('');
  }
  set textContent(value) {
    this._text = String(value);
    for (const child of this.children) child.setConnected(false);
    this.children = [];
  }
  get isConnected() { return this._connected; }
  setConnected(flag) {
    this._connected = flag;
    for (const child of this.children) child.setConnected(flag);
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
      node.setConnected(this._connected);
    }
  }
  prepend(...nodes) {
    for (const node of nodes.reverse()) {
      node.parent = this;
      this.children.unshift(node);
      node.setConnected(this._connected);
    }
  }
  replaceChildren(...nodes) {
    for (const child of this.children) { child.parent = null; child.setConnected(false); }
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }
  remove() {
    if (!this.parent) return;
    const index = this.parent.children.indexOf(this);
    if (index >= 0) this.parent.children.splice(index, 1);
    this.parent = null;
    this.setConnected(false);
  }
  contains(node) {
    return this.children.some(child => child === node || child.contains(node));
  }
  addEventListener(type, fn) {
    (this.listeners[type] ||= []).push(fn);
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null; }
  querySelectorAll(selector) {
    assert.equal(selector, 'button');
    const result = [];
    const visit = node => {
      if (node.tagName === 'BUTTON') result.push(node);
      for (const child of node.children) visit(child);
    };
    visit(this);
    return result;
  }
  click() {
    if (this.disabled) return;
    const event = { preventDefault() {}, stopPropagation() {} };
    if (typeof this.onclick === 'function') this.onclick(event);
    for (const fn of this.listeners.click || []) fn(event);
  }
  showModal() { this.open = true; }
  close() {
    this.open = false;
    for (const fn of this.listeners.close || []) fn({});
  }
  focus() {}
  select() {}
}

function makeAccountUi(options = {}) {
  const body = new FakeElement('body');
  body.setConnected(true);
  const document = {
    readyState: 'complete',
    body,
    createElement(tag) { return new FakeElement(tag); },
    getElementById(id) {
      let found = null;
      const visit = node => {
        if (found) return;
        if (node.id === id) { found = node; return; }
        for (const child of node.children) visit(child);
      };
      visit(body);
      return found;
    },
    querySelectorAll(selector) { return body.querySelectorAll(selector); },
    addEventListener() {}
  };
  const elements = new Map();
  const sessionMap = new Map(Object.entries(options.session || {}));
  const sessionStorage = {
    getItem: key => sessionMap.has(key) ? sessionMap.get(key) : null,
    setItem: (key, value) => sessionMap.set(key, String(value)),
    removeItem: key => sessionMap.delete(key)
  };
  const location = {
    pathname: options.pathname || '/online/',
    hash: '',
    replaced: null,
    reloaded: 0,
    replace(url) { this.replaced = url; },
    reload() { this.reloaded++; }
  };
  const state = {
    account: accountA,
    email: 'owner@example.invalid',
    consent: { version: '2026-12', acceptedAt: '2026-12-24T09:00:00.000Z' },
    devices: [
      { id: 'current-session', device: 'Текущий браузер', game: 'hm', current: true, createdAt: '2026-12-24T09:00:00.000Z' },
      { id: 'other-session', device: 'Телефон', game: 'hm', current: false, createdAt: '2026-12-23T09:00:00.000Z' }
    ],
    history: options.history === undefined ? [
      { revision: 3, savedAt: '2026-12-24T10:03:00.000Z', name: 'Третий', xp: 30, wins: 3 },
      { revision: 2, savedAt: '2026-12-23T10:02:00.000Z', name: 'Второй', xp: 20, wins: 2 },
      { revision: 1, savedAt: '2026-12-22T10:01:00.000Z', name: 'Первый', xp: 10, wins: 1 }
    ] : options.history,
    devicesError: options.devicesError || null,
    historyError: options.historyError || null,
    onRestore: options.onRestore || null,
    consentVersion: options.consentVersion === undefined ? '2026-12' : options.consentVersion,
    requestError: options.requestError || null,
    verifyError: options.verifyError || null,
    onVerify: options.onVerify || null
  };
  const calls = { devices: 0, history: 0, restore: [], revoke: [], logout: 0, status: 0, request: [], verify: [] };
  const account = {
    async status() {
      calls.status++;
      return { ready: true, login: true, game: 'hm', ...(state.consentVersion ? { consentVersion: state.consentVersion } : {}) };
    },
    async request(email) {
      calls.request.push(email);
      if (state.requestError) throw state.requestError;
      return { challenge: 'challenge-main-1' };
    },
    async verify(challenge, code, consent) {
      calls.verify.push([challenge, code, consent]);
      if (state.consentVersion && (consent?.accepted !== true || consent.version !== state.consentVersion)) {
        const error = Error('consent_required');
        error.code = 'consent_required';
        error.status = 400;
        throw error;
      }
      if (state.verifyError) throw state.verifyError;
      if (state.onVerify) await state.onVerify({ challenge, code, consent, state });
      return { verified: true };
    },
    async devices() {
      calls.devices++;
      if (state.devicesError) throw state.devicesError;
      return {
        account: state.account,
        email: state.email,
        consent: state.consent,
        devices: state.devices.map(item => ({ ...item }))
      };
    },
    async history() {
      calls.history++;
      if (state.historyError) throw state.historyError;
      return { account: state.account, history: state.history.map(item => ({ ...item })) };
    },
    async restore(accountId, expected, source) {
      calls.restore.push([accountId, expected, source]);
      if (state.onRestore) return state.onRestore({ accountId, expected, source, state });
      const chosen = state.history.find(item => item.revision === source);
      state.history = [{
        revision: expected + 1,
        savedAt: '2026-12-24T12:00:00.000Z',
        name: chosen.name,
        xp: chosen.xp,
        wins: chosen.wins
      }, ...state.history];
      return { account: accountId, revision: expected + 1 };
    },
    async revoke(accountId, target) {
      calls.revoke.push([accountId, target]);
      return { account: accountId, revoked: 1 };
    },
    async logout() {
      calls.logout++;
      return { loggedOut: true };
    }
  };
  const window = { addEventListener() {},async hmVerifyExit(){calls.checks=(calls.checks||0)+1} };
  const context = {
    confirm:()=>true,window, document, location, sessionStorage,
    HMAccountClient: {
      create: () => account,
      mapError: accountClient.mapError,
      consentPayload: accountClient.consentPayload
    },
    URLSearchParams, Date, Number, Array, Object, JSON, Error, Promise,
    setInterval: () => 0, setTimeout
  };
  vm.runInNewContext(read('js/hm-online-account.js'), context, { filename: 'js/hm-online-account.js' });
  const open = () => {
    const button = document.getElementById('hm-account-button');
    assert.ok(button, 'account button must be placed');
    button.click();
    return document.getElementById('hm-account-dialog');
  };
  return { body, document, location, sessionStorage, state, calls, account, open, elements };
}

function settle() {
  return new Promise(resolve => setImmediate(resolve));
}
async function settleAll() {
  for (let i = 0; i < 30; i++) await settle();
}

function buttonByLabel(dialog, label) {
  return dialog.querySelectorAll('button').find(button => button.getAttribute('aria-label') === label);
}
function buttonByText(dialog, text) {
  return dialog.querySelectorAll('button').find(button => button.textContent === text);
}
function findBy(node, predicate) {
  if (predicate(node)) return node;
  for (const child of node.children) {
    const found = findBy(child, predicate);
    if (found) return found;
  }
  return null;
}

test('main page exposes direct email registration/login with consent and pending restore', async () => {
  const unauthorized = Object.assign(Error('unauthorized'), { code: 'unauthorized', status: 401 });
  const ui = makeAccountUi({ pathname: '/', devicesError: unauthorized });
  ui.open();
  await settleAll();
  const dialog = ui.document.getElementById('hm-account-dialog');
  assert.ok(dialog, 'main page dialog must stay open on 401');
  assert.equal(ui.location.replaced, null, '401 on main page must not redirect to arena');
  assert.match(dialog.textContent, /Вход и регистрация по почте/);
  assert.match(dialog.textContent, /Новый аккаунт создаётся автоматически/);
  const email = ui.document.getElementById('hm-account-email');
  const code = ui.document.getElementById('hm-account-code');
  const consent = ui.document.getElementById('hm-account-consent');
  const consentRow = ui.document.getElementById('hm-account-consent-row');
  const form = findBy(dialog, node => node.tagName === 'FORM');
  assert.ok(email && code && consent && consentRow && form);
  assert.equal(consentRow.hidden, false);
  assert.match(dialog.textContent, /редакция 2026-12/);
  assert.equal(Boolean(consent.checked), false);

  email.value = ' new@example.invalid ';
  await form.onsubmit({ preventDefault() {} });
  await settleAll();
  assert.deepEqual(ui.calls.request, ['new@example.invalid']);
  assert.match(ui.sessionStorage.getItem('hm-arena-auth-pending-v1'), /challenge-main-1/);
  assert.equal(email.readOnly, true);
  assert.equal(code.required, true);
  assert.match(dialog.textContent, /Введите код из письма\./);

  code.value = '123456';
  await form.onsubmit({ preventDefault() {} });
  await settleAll();
  assert.equal(ui.calls.verify.length, 0);
  assert.match(dialog.textContent, /Подтвердите согласие на обработку данных\./);

  ui.state.devicesError = null;
  consent.checked = true;
  await form.onsubmit({ preventDefault() {} });
  await settleAll();
  assert.deepEqual(ui.calls.verify, [['challenge-main-1', '123456', { accepted: true, version: '2026-12' }]]);
  assert.equal(ui.sessionStorage.getItem('hm-arena-auth-pending-v1'), null);
  assert.equal(ui.calls.devices, 2);
  assert.equal(ui.calls.history, 1);
  assert.match(dialog.textContent, /Вход выполнен\. Облачные сохранения и сеансы загружены\./);
  assert.match(dialog.textContent, /Почта: owner@example\.invalid/);
  assert.ok(buttonByLabel(dialog, 'Восстановить ревизию 2'));

  buttonByText(dialog, 'Выйти на этом устройстве').click();
  await settleAll();
  assert.equal(ui.calls.logout, 1);
  assert.equal(ui.location.replaced, null);
  assert.ok(ui.document.getElementById('hm-account-email'), 'logout on main page returns to login');

  const pendingUi = makeAccountUi({
    pathname: '/',
    devicesError: unauthorized,
    session: {
      'hm-arena-auth-pending-v1': JSON.stringify({ challenge: 'chal-restored', email: 'restore@example.invalid', at: Date.now() })
    }
  });
  pendingUi.open();
  await settleAll();
  const pendingDialog = pendingUi.document.getElementById('hm-account-dialog');
  assert.equal(pendingUi.document.getElementById('hm-account-email').value, 'restore@example.invalid');
  assert.equal(pendingUi.document.getElementById('hm-account-email').readOnly, true);
  assert.equal(pendingUi.document.getElementById('hm-account-pin-row').hidden, false);
  assert.match(pendingDialog.textContent, /Введите ранее полученный код из письма\./);
  buttonByText(pendingDialog, 'Изменить адрес').click();
  assert.equal(pendingUi.sessionStorage.getItem('hm-arena-auth-pending-v1'), null);
  assert.equal(pendingUi.document.getElementById('hm-account-email').readOnly, false);
  assert.equal(pendingUi.document.getElementById('hm-account-pin-row').hidden, true);
  assert.match(pendingDialog.textContent, /Введите почту, чтобы войти или зарегистрироваться\./);

  const index = read('index.html');
  const battleAt = index.indexOf('js/hm-network-battle.js');
  const clientAt = index.indexOf('js/hm-account-client.js');
  const uiAt = index.indexOf('js/hm-online-account.js');
  const bootAt = index.indexOf('js/boot.js');
  assert.ok(battleAt > 0 && battleAt < clientAt && clientAt < uiAt && uiAt < bootAt);
  assert.ok(read('js/hm-online-account.js').includes('Вход и регистрация по почте'));
});

test('account dialog lists cloud saves, confirms restore, keeps history and reports conflicts', async () => {
  const ui = makeAccountUi();
  ui.open();
  await settleAll();
  const dialog = ui.document.getElementById('hm-account-dialog');
  assert.ok(dialog);
  assert.equal(ui.calls.devices, 1);
  assert.equal(ui.calls.history, 1);
  let text = dialog.textContent;
  assert.match(text, /Облачные сохранения/);
  assert.match(text, /Ревизия 3 · Третий · 30 опыта · 3 побед · .* · текущее/);
  assert.match(text, /Ревизия 2 · Второй · 20 опыта · 2 побед/);
  assert.ok(buttonByLabel(dialog, 'Восстановить ревизию 2'));
  assert.ok(buttonByLabel(dialog, 'Восстановить ревизию 1'));
  assert.equal(buttonByLabel(dialog, 'Восстановить ревизию 3'), undefined);
  assert.equal(ui.calls.restore.length, 0);

  buttonByLabel(dialog, 'Восстановить ревизию 2').click();
  assert.match(dialog.textContent, /Восстановить сохранение ревизии 2\?/);
  assert.match(dialog.textContent, /останется в истории/);
  assert.ok(buttonByLabel(dialog, 'Подтвердить восстановление ревизии 2'));
  assert.ok(buttonByText(dialog, 'Отмена'));
  assert.equal(ui.calls.restore.length, 0);

  buttonByText(dialog, 'Отмена').click();
  assert.ok(buttonByLabel(dialog, 'Восстановить ревизию 2'));
  assert.ok(!dialog.textContent.includes('Восстановить сохранение ревизии 2?'));

  buttonByLabel(dialog, 'Восстановить ревизию 2').click();
  buttonByLabel(dialog, 'Подтвердить восстановление ревизии 2').click();
  await settleAll();
  assert.deepEqual(ui.calls.restore, [[accountA, 3, 2]]);
  assert.equal(ui.calls.devices, 2);
  assert.equal(ui.calls.history, 2);
  text = dialog.textContent;
  assert.match(text, /Сохранение ревизии 2 восстановлено как новая ревизия 4\. Перезагрузите игру/);
  assert.match(text, /Ревизия 4 · Второй · 20 опыта · 2 побед · .* · текущее/);
  assert.match(text, /Ревизия 3 · Третий/);
  assert.ok(buttonByLabel(dialog, 'Восстановить ревизию 3'));
  assert.equal(buttonByLabel(dialog, 'Восстановить ревизию 4'), undefined);

  // A write race returns 409: reload the list and require a second explicit confirmation.
  ui.state.onRestore = async ({ expected, source, state }) => {
    state.history = [{
      revision: expected + 1,
      savedAt: '2026-12-24T12:05:00.000Z',
      name: 'Другое устройство',
      xp: 40,
      wins: 4
    }, ...state.history];
    const error = Error('revision_conflict');
    error.code = 'revision_conflict';
    error.status = 409;
    throw error;
  };
  buttonByLabel(dialog, 'Восстановить ревизию 3').click();
  buttonByLabel(dialog, 'Подтвердить восстановление ревизии 3').click();
  await settleAll();
  assert.deepEqual(ui.calls.restore.at(-1), [accountA, 4, 3]);
  assert.equal(ui.calls.history, 3);
  text = dialog.textContent;
  assert.match(text, /Сохранение на сервере уже изменилось\. Список обновлён, подтвердите восстановление ещё раз\./);
  assert.match(text, /Ревизия 5 · Другое устройство · 40 опыта · 4 побед · .* · текущее/);
  assert.ok(buttonByLabel(dialog, 'Восстановить ревизию 4'));
  assert.equal(buttonByLabel(dialog, 'Подтвердить восстановление ревизии 3'), undefined);
});

test('account dialog degrades history gracefully, keeps sessions/logout and redirects on 401', async () => {
  const unavailable = makeAccountUi({ historyError: Object.assign(Error('network'), { code: 'network', status: 0 }) });
  unavailable.open();
  await settleAll();
  const dialog = unavailable.document.getElementById('hm-account-dialog');
  assert.match(dialog.textContent, /История сохранений временно недоступна\./);
  assert.match(dialog.textContent, /Телефон/);
  assert.match(dialog.textContent, /Согласие на обработку данных: редакция 2026-12/);
  assert.equal(dialog.querySelectorAll('button').filter(button => button.textContent === 'Восстановить').length, 0);

  unavailable.sessionStorage.setItem('hm-arena-auth-pending-v1', '{"challenge":"old"}');
  buttonByText(dialog, 'Выйти на этом устройстве').click();
  await settleAll();
  assert.equal(unavailable.calls.checks, 1);
  assert.equal(unavailable.calls.logout, 1);
  assert.equal(unavailable.sessionStorage.getItem('hm-arena-auth-pending-v1'), null);
  assert.equal(unavailable.location.replaced, '/online/arena.html#start');

  const malformed = makeAccountUi({ history: [{ revision: 0, name: 'bad' }] });
  malformed.open();
  await settleAll();
  assert.match(malformed.document.getElementById('hm-account-dialog').textContent, /История сохранений временно недоступна\./);

  const unauthorized = makeAccountUi({
    devicesError: Object.assign(Error('unauthorized'), { code: 'unauthorized', status: 401 })
  });
  unauthorized.open();
  await settleAll();
  assert.equal(unauthorized.location.replaced, '/online/arena.html#start');
  assert.equal(unauthorized.document.getElementById('hm-account-dialog'), null);

  for (const needle of ['account.history()', 'account.restore(', 'Облачные сохранения', 'Подтвердить', 'останется в истории', 'revision_conflict']) {
    assert.ok(read('js/hm-online-account.js').includes(needle), needle);
  }
  assert.doesNotMatch(read('js/hm-online-account.js'), /localStorage|innerHTML|console\.(?:log|info|error)/);
});
