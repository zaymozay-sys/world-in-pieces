'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const accountClient = require('../js/hm-account-client.js');
const uiFiles = ['js/hm-network-lobby-ui.js', 'ops/hm005/hm-network-lobby-ui.js'];
const pendingKey = 'hm-arena-auth-pending-v1';
const inviteKey = 'hm007-invite';
const inviteCode = 'a'.repeat(32);

function makeElement(id) {
  return {
    id, hidden: false, textContent: '', value: '', readOnly: false,
    required: false, disabled: false, inert: false, onclick: null, onsubmit: null,
    focus() {}, select() {}, addEventListener() {},
    querySelector() { return makeElement(id + '-button'); },
    querySelectorAll() { return []; }
  };
}

function storage(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, String(v)]));
  return {
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k)
  };
}

function workSettled() {
  return new Promise(resolve => setImmediate(resolve));
}

async function settle() {
  for (let i = 0; i < 20; i++) await workSettled();
}

async function loadUi(rel, options = {}) {
  const elements = new Map();
  const initiallyHidden = new Set([
    'login', 'pin', 'consent-row', 'signout', 'hero-summary', 'actions',
    'accept', 'linkbox', 'leave', 'rematch', 'resume'
  ]);
  for (const id of [
    'login', 'rematch', 'email', 'code', 'pin', 'send', 'reset', 'signout',
    'hero-create', 'hero-summary', 'return-game', 'consent-row', 'consent-version',
    'consent', 'status', 'actions', 'accept', 'queue', 'invite', 'linkbox',
    'link', 'leave', 'resume', 'copy', 'availability', 'past', 'results'
  ]) {
    const element = makeElement(id);
    element.hidden = initiallyHidden.has(id);
    elements.set(id, element);
  }
  elements.get('results').rows=[];
  elements.get('results').replaceChildren=()=>{elements.get('results').rows=[];};
  elements.get('results').append=row=>elements.get('results').rows.push(row.textContent);
  const listeners = { document: {}, window: {} };
  const calls = {
    hero: 0, status: 0, accept: [], request: [], verify: [],
    logout: 0, fetch: [], reloads: 0, replaced: null
  };
  const location = {
    pathname: options.pathname || '/online/arena.html',
    hash: options.hash || '',
    href: 'https://wipgame.ru' + (options.pathname || '/online/arena.html') + (options.hash || ''),
    reload() { calls.reloads++; },
    replace(url) { calls.replaced = url; }
  };
  const sessionStorage = storage(options.sessionInit);
  const document = {
    hidden: false,
    createElement: makeElement,
    getElementById: id => elements.get(id) || null,
    querySelectorAll: sel => sel === 'button' ? [...elements.values()] : [],
    addEventListener(type, fn) { listeners.document[type] = fn; }
  };
  const hero = options.hero || (async () => ({ character: { profile: { name: 'Герой' } } }));
  const api = Object.assign({
    hero: async () => { calls.hero++; return hero(); },
    status: async () => { calls.status++; return { state: 'idle', rematchAvailable: false }; },
    createHero: async () => ({}),
    queue: async () => ({ state: 'queued' }),
    invite: async () => ({ state: 'idle' }),
    accept: async code => { calls.accept.push(code); return { state: 'idle', rematchAvailable: false }; },
    rematch: async () => ({ state: 'queued' }),
    leave: async () => ({ state: 'idle' }),
    invitationURL: code => 'https://wipgame.ru/online/arena.html#invite=' + code
  }, options.api);
  const account = Object.assign({
    status: async () => ({ ready: true, login: true }),
    request: async email => { calls.request.push(email); return { challenge: 'ch-1' }; },
    verify: async (challenge, code, consent) => { calls.verify.push({ challenge, code, consent }); return { verified: true }; },
    logout: async () => { calls.logout++; return { loggedOut: true }; },
    devices: async () => ({ account: 'test', email: 'owner@example.invalid', devices: [] }),
    revoke: async () => ({})
  }, options.account);
  const fetchImpl = async (url, init) => {
    calls.fetch.push([url, init]);
    if (options.fetch) return options.fetch(url, init);
    throw Error('unexpected fetch: ' + url);
  };
  const window = {
    addEventListener(type, fn) { listeners.window[type] = fn; }
  };
  const context = {
    document, window, location, sessionStorage, history: { replaceState() {} },
    navigator: { clipboard: {} }, fetch: fetchImpl,
    HMNetworkLobby: { create: () => api },
    HMAccountClient: { create: () => account, mapError: accountClient.mapError, consentPayload: accountClient.consentPayload },
    URLSearchParams, AbortSignal, setInterval: () => 0, setTimeout,
    console
  };
  vm.runInNewContext(read(rel), context, { filename: rel });
  await settle();
  return { rel, elements, listeners, calls, location, sessionStorage, api, account, el: id => elements.get(id) };
}

test('lobby UI redirects every legacy non-arena pathname to /online/arena.html with its hash', async () => {
  for (const rel of uiFiles) {
    const h = await loadUi(rel, { pathname: '/network-lobby.html', hash: '#invite=' + inviteCode });
    assert.equal(h.calls.replaced, '/online/arena.html#invite=' + inviteCode, rel);
    assert.equal(h.calls.hero, 0, rel);
    assert.equal(h.sessionStorage.getItem(inviteKey), null, rel);
  }
  const html = read('network-lobby.html');
  assert.ok(html.includes("if(location.pathname!=='/online/arena.html')location.replace('/online/arena.html'+location.hash);"));
  assert.ok(html.includes('id="return-game"'));
  assert.ok(html.includes('/online/battle.html#hm-arena'));
  assert.doesNotMatch(html, /Проверочный сетевой режим/);
  for (const rel of ['js/hm-network-lobby.js', 'js/en.js', 'js/screens.js']) {
    assert.ok(read(rel).includes('/online/arena.html'), rel);
  }
  assert.ok(read('js/hm-network-battle.js').includes("location.replace('/online/arena.html#return')"));
  assert.ok(read('js/boot.js').includes("location.hash==='#hm-arena'"));
  assert.ok(read('js/boot.js').includes("location.replace('/online/battle.html#hm-arena')"));
  assert.ok(read('js/hm-online-account.js').includes("sessionStorage.removeItem('hm-arena-auth-pending-v1')"));
});

test('pending OTP restore, verify success and reset are gated by the shared client', async () => {
  for (const rel of uiFiles) {
    const pending = { challenge: 'ch-restored', email: 'user@example.invalid', at: Date.now() };
    const unauthorized = async () => { throw Object.assign(Error('unauthorized'), { status: 401 }); };
    const h = await loadUi(rel, {
      hero: unauthorized,
      sessionInit: { [pendingKey]: JSON.stringify(pending) }
    });
    assert.equal(h.el('email').value, pending.email, rel);
    assert.equal(h.el('pin').hidden, false, rel);
    assert.equal(h.el('reset').hidden, false, rel);
    assert.equal(h.el('send').textContent, 'Войти', rel);
    assert.equal(h.el('login').hidden, false, rel);
    assert.equal(h.el('signout').hidden, true, rel);
    assert.equal(h.el('status').textContent, 'Введите ранее полученный код из письма.', rel);
    assert.equal(h.sessionStorage.getItem(pendingKey), JSON.stringify(pending), rel);

    h.el('code').value = '123456';
    await h.el('login').onsubmit({ preventDefault() {} });
    assert.deepEqual(h.calls.verify, [{ challenge: 'ch-restored', code: '123456', consent: undefined }], rel);
    assert.equal(h.calls.reloads, 1, rel);
    assert.equal(h.sessionStorage.getItem(pendingKey), null, rel);
  }
});

test('stale or malformed pending OTP state is ignored and request stores a trimmed pending challenge', async () => {
  for (const rel of uiFiles) {
    const unauthorized = async () => { throw Object.assign(Error('unauthorized'), { status: 401 }); };
    for (const stale of [
      { challenge: 'old', email: 'old@example.invalid', at: Date.now() - 900001 },
      { challenge: '', email: 'old@example.invalid', at: Date.now() },
      { challenge: 'old', email: 'old@example.invalid', at: 'now' }
    ]) {
      const ignored = await loadUi(rel, {
        hero: unauthorized,
        sessionInit: { [pendingKey]: JSON.stringify(stale) }
      });
      assert.equal(ignored.el('email').value, '', rel);
      assert.equal(ignored.el('code').required, false, rel);
      assert.equal(ignored.el('status').textContent, 'Войдите по почте, чтобы продолжить.', rel);
    }

    const h = await loadUi(rel, { hero: unauthorized });
    assert.equal(h.el('status').textContent, 'Войдите по почте, чтобы продолжить.', rel);
    h.el('email').value = '  User@Example.invalid  ';
    await h.el('login').onsubmit({ preventDefault() {} });
    assert.deepEqual(h.calls.request, ['User@Example.invalid'], rel);
    const saved = JSON.parse(h.sessionStorage.getItem(pendingKey));
    assert.equal(saved.challenge, 'ch-1', rel);
    assert.equal(saved.email, 'User@Example.invalid', rel);
    assert.ok(Number.isFinite(saved.at) && Date.now() - saved.at < 5000, rel);
    assert.equal(h.el('pin').hidden, false, rel);
    assert.equal(h.el('send').textContent, 'Войти', rel);
    assert.equal(h.el('status').textContent, 'Введите код из письма.', rel);

    h.el('reset').onclick();
    assert.equal(h.sessionStorage.getItem(pendingKey), null, rel);
    assert.equal(h.el('email').readOnly, false, rel);
    assert.equal(h.el('pin').hidden, true, rel);
    assert.equal(h.el('send').textContent, 'Получить код', rel);
  }
});

test('missing-hero states read /api/v1/save without changing progress and keep production form hidden', async () => {
  for (const rel of uiFiles) {
    const isProd = rel.startsWith('ops/');
    for (const scenario of [
      {
        save: null,
        message: 'У этого аккаунта ещё нет сохранённого героя. Откройте игру и создайте персонажа.',
        link: 'Открыть игру и создать героя'
      },
      {
        save: { revision: 5, profile: { items: [], faction: 'human' } },
        message: 'Сохранение найдено (ревизия 5), но арена не видит героя. Прогресс не изменён.',
        link: 'Открыть сохранённую игру'
      }
    ]) {
      const h = await loadUi(rel, {
        hero: async () => ({ character: null }),
        fetch: async () => ({ ok: true, status: 200, json: async () => ({ save: scenario.save }) })
      });
      assert.equal(h.calls.fetch.length, 1, rel);
      assert.equal(h.calls.fetch[0][0], '/api/v1/save', rel);
      assert.equal(h.calls.fetch[0][1].credentials, 'same-origin', rel);
      assert.equal(h.calls.fetch[0][1].cache, 'no-store', rel);
      assert.equal(h.calls.fetch[0][1].method, undefined, rel);
      assert.equal(h.el('status').textContent, scenario.message, rel);
      assert.equal(h.el('return-game').textContent, scenario.link, rel);
      assert.equal(h.el('login').hidden, true, rel);
      assert.equal(h.el('hero-create').hidden, isProd, rel);
    }

    const cloudDown = await loadUi(rel, {
      hero: async () => ({ character: null }),
      fetch: async () => ({ ok: false, status: 503, json: async () => ({ error: 'unavailable' }) })
    });
    assert.equal(cloudDown.calls.fetch.length, 1, rel);
    assert.equal(cloudDown.el('status').textContent, 'Сетевой сервер недоступен. Попробуйте позже.', rel);
    assert.notEqual(cloudDown.el('status').textContent, 'У этого аккаунта ещё нет сохранённого героя. Откройте игру и создайте персонажа.', rel);
  }
});

test('valid invite hash persists for campaign, invalid is ignored and successful accept clears it', async () => {
  for (const rel of uiFiles) {
    const h = await loadUi(rel, { hash: '#invite=' + inviteCode });
    assert.equal(h.sessionStorage.getItem(inviteKey), inviteCode, rel);
    assert.equal(h.el('accept').hidden, false, rel);
    h.el('accept').onclick();
    await settle();
    assert.deepEqual(h.calls.accept, [inviteCode], rel);
    assert.equal(h.sessionStorage.getItem(inviteKey), null, rel);

    const invalid = await loadUi(rel, { hash: '#invite=not-a-valid-code' });
    assert.equal(invalid.sessionStorage.getItem(inviteKey), null, rel);
    assert.equal(invalid.el('accept').hidden, true, rel);
  }

  const campaign = read('ops/hm005/campaign.js');
  assert.equal(read('js/hm-campaign.js'), campaign);
  assert.ok(campaign.includes("const endpoint='/api/v1/save'"));
  assert.ok(campaign.includes("script.src='/online/game.js?hm307fix1'"));
  assert.ok(campaign.includes("sessionStorage.getItem('hm007-invite')"));
  assert.ok(campaign.includes('/^[a-f0-9]{32}$/'));
  assert.ok(campaign.includes("'#invite='+invite"));
  assert.doesNotMatch(campaign, /\/qa\/hm\/campaign|hm_qa_test/);
});

test('Stage 2 UI source guards, sync gating and production builder/installer contracts stay aligned', () => {
  for (const rel of uiFiles) {
    const ui = read(rel);
    assert.ok(ui.includes("location.pathname!=='/online/arena.html'"), rel);
    assert.ok(ui.includes(pendingKey), rel);
    assert.ok(ui.includes(inviteKey), rel);
    assert.ok(ui.includes(rel.startsWith("ops/")?"const sync=()=>{if(!busy&&!document.hidden&&login.hidden)run(api.status,true)}":"const sync=()=>{if(!busy&&!document.hidden&&login.hidden)run(api.status)}"), rel);
    assert.ok(ui.includes("e.status===401?(challenge?'Введите ранее полученный код из письма.':'Войдите по почте, чтобы продолжить.')"), rel);
    assert.ok(ui.includes("location.replace('/online/battle.html#hm-arena')"), rel);
    assert.ok(ui.includes("el('reset').onclick=()=>{remember(null);step(null);}"), rel);
  }
  assert.ok(read('js/hm-network-lobby-ui.js').includes('form.hidden=heroReady;'));
  assert.ok(read('ops/hm005/hm-network-lobby-ui.js').includes('form.hidden=true;'));
  assert.ok(read('ops/hm005/package.cjs').includes('?hm341'));
  assert.ok(read('ops/hm005/package.py').includes('package.cjs'));
  const install = read('ops/hm005/install.sh');
  for (const needle of ['id="return-game"', 'hm-arena-auth-pending-v1', 'hm007-invite', 'hm-network-lobby-ui.js?hm307fix1', 'campaign.js?hm307fix1', 'web /online/hm-network-lobby-ui.js | cmp - online/hm-network-lobby-ui.js']) {
    assert.ok(install.includes(needle), needle);
  }
});

test('production lobby displays cloud hero but requires trusted arena profile',async()=>{
 const h=await loadUi('ops/hm005/hm-network-lobby-ui.js',{
  hero:async()=>({character:null}),
  fetch:async()=>({ok:true,json:async()=>({account:'a',save:{revision:5,profile:{name:'Лес',faction:'elf',items:[]}}})})
 });
 assert.equal(h.el('hero-summary').textContent,'Лес');
 assert.equal(h.el('hero-create').hidden,true);
 assert.equal(h.el('actions').hidden,true);
 assert.equal(h.calls.status,1);
 assert.equal(h.calls.fetch[0][1].method,undefined);
});

 test('production lobby resumes active match even without trusted profile',async()=>{
 const h=await loadUi('ops/hm005/hm-network-lobby-ui.js',{
 hero:async()=>({character:{profile:{name:'Лес'}},blocked:'campaign-busy'}),
 api:{status:async()=>({state:'matched',view:{matchId:'existing'}})}
 });
 assert.equal(h.el('resume').hidden,false);
 assert.equal(h.el('actions').hidden,true);
 assert.equal(h.location.pathname,'/online/arena.html');
 assert.equal(h.calls.replaced,'/online/battle.html#hm-arena');
 });

test('production lobby explains the exact hero failure and does not blame equipment',async()=>{
 const rel='ops/hm005/hm-network-lobby-ui.js';
 for(const [blocked,detail,expected] of [
  ['profile-invalid','identity','имя или народ'],
  ['profile-invalid','experience','опыт'],
  ['profile-invalid','inventory','инвентарь'],
  ['campaign-busy','campaign-marker','Завершите бой в кампании']
 ]){
  const h=await loadUi(rel,{hero:async()=>({character:{profile:{name:'Лес'}},blocked,detail})});
  assert.equal(h.el('actions').hidden,true);
  assert.equal(h.el('availability').hidden,false);
  assert.ok(h.el('availability').textContent.includes(expected));
  assert.doesNotMatch(h.el('availability').textContent,/Проверьте экипировку/);
 }
 const h=await loadUi(rel,{hero:async()=>({character:null}),fetch:async()=>({ok:true,json:async()=>({account:'a',save:null})})});
 assert.equal(h.el('availability').hidden,true);
 assert.match(h.el('status').textContent,/ещё нет сохранённого героя/);
});

test('arena history displays new names and reasons; older entries still display',async()=>{
 const h=await loadUi('ops/hm005/hm-network-lobby-ui.js',{api:{history:async()=>({
  totals:{wins:1,losses:1,draws:0},items:[
   {endedAt:1,result:'win',opponent:{name:'Арктур',level:4},reason:'timeout-limit'},
   {endedAt:2,result:'loss',opponent:{level:5}}
  ]
 })}});
 h.el('past').open=true;
 await h.el('past').ontoggle();
 assert.match(h.el('results').rows[0],/Арктур \(ур\. 4\) · Лимит пропусков хода/);
 assert.match(h.el('results').rows[1],/Соперник \(ур\. 5\)$/);
});
