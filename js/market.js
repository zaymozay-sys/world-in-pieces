if (typeof _t === 'undefined' && typeof require === 'function') require('./i18n.js'); // i18n
/* Торговые ряды (версия 1.3.0): объявления игрока о продаже вещей, ресурсов, расходников и боеприпасов.

   Пока у игры нет сервера, лоты покупают странствующие купцы: чем ближе цена к справедливой, тем быстрее.
   Логика здесь — без интерфейса и без хранилища (можно тестировать в Node): лоты лежат в Profile.data.market,
   окно — Screens 'market'. Когда появится сервер, «купцы» заменятся живыми покупателями: формат лота уже
   годится для обмена (что продаётся, сколько, за сколько, когда выставлено).

   Лот: { id, kind: 'item'|'res'|'cons'|'ammo', key, n, price, fair, listedAt, checkedAt, entry? }
     item — entry (сама вещь { uid, id, tier, runes }); res — key 'вид:цвет'; cons/ammo — key вида. price — за весь лот. */

const MK_G = (typeof Gear !== 'undefined') ? Gear : require('./items.js');
const MK_B = (typeof Bestiary !== 'undefined') ? Bestiary : require('./bestiary.js');

const Market = (() => {
  const FEE = 0.05;              // сбор за место: 5% от цены (не возвращается при снятии)
  const MAX_LOTS = 8;            // одновременно выставлено не больше
  const BASE_MIN = 12;           // при справедливой цене лот уходит в среднем за ~12 минут
  const NEVER = 3;               // дороже справедливой в 3 раза и больше — не купят никогда
  const PRICE_STEPS = [0.6, 0.8, 1, 1.15, 1.3];   // кнопки цены: доля от справедливой (1.6.6: вариант А аудита — цикл «Лавка → ряды» не прибылен)

  // Справедливая цена одной штуки — ориентир купцов (дороже продажи в Лавку, дешевле покупки в Лавке).
  function fairUnit(kind, key, entry, unitPrice) {
    if (kind === 'item') { const it = MK_G.item(entry); return Math.max(1, Math.round(it.price * 0.45 * MK_G.wearFactor(entry) * MK_G.sellTierK(it.tier))); }   // 2.3.8: × кривая продажи по цвету   // 1.6.6: изношенная вещь дешевле
    if (kind === 'res') { const [k, t] = key.split(':'); return Math.max(1, Math.round(MK_B.resSellPrice(k, Number(t)) * 1.8)); }   // 2.3.8: от цены продажи в Лавку, а не от полной
    if (kind === 'ammo') return Math.max(1, Math.round((unitPrice || 1) * 0.45));   // 2.3.8: 0,5 → 0,45; 2.2.9: боеприпасы делаются в Кузнице — ниже, чтобы «изготовить → в ряды» не давало прибыли
    return Math.max(1, Math.floor((unitPrice || 1) * 0.65));     // 2.3.8: 0,75 → 0,7 (иначе «Лавка → ряды» с Ратушей даёт прибыль); cons: от цены в Лавке
  }
  const fee = (price, rate = FEE) => Math.max(1, Math.round(price * rate));
  // Стоимость запасов фиксируется при получении, а не пересчитывается по
  // уровню героя при продаже. Для старых цветных вещей известен хотя бы цвет.
  // Для старых бесцветных запасов без истории — безопасная оценка первого уровня.
  function stockReference(kind, key, level, legacy = false) {
    const H = typeof Hero !== 'undefined' ? Hero : require('./hero.js');
    const A = typeof Ammo !== 'undefined' ? Ammo : require('./ammo.js');
    if (kind === 'cons') {
      const p = MK_G.parseCons(key), c = MK_G.CONSUMABLES[p.base];
      if (!c) return 0;
      return H.battleConsumablePrice(c.price, p.tier ? H.itemLevel(p.tier) : legacy ? 1 : level);
    }
    const p = A.parse(key), c = A.CATALOG[p.kind];
    return p.ok && c ? H.battleConsumablePrice(c.price, legacy ? 1 : level) : 0;
  }
  function stockCount(rows) { return rows.reduce((a,b)=>a+b.n,0); }
  function splitStock(rows, n) {
    let left=n; const taken=[], rest=[];
    for(const b of rows){
      const take=Math.min(left,b.n);
      if(take>0)taken.push({n:take,unit:b.unit});
      if(b.n>take)rest.push({n:b.n-take,unit:b.unit});
      left-=take;
    }
    return {taken,rest};
  }
  function appendStock(rows, batch) {
    if(!batch.n)return;
    const last=rows[rows.length-1];
    if(last && last.unit===batch.unit)last.n+=batch.n;
    else rows.push({...batch});
  }
  function syncStockBasis(d, legacy=false) {
    const H=typeof Hero !== 'undefined' ? Hero : require('./hero.js');
    const level=H.levelOf(d.xp||0).level;
    const ledger=d.stockBasis && typeof d.stockBasis==='object' && !Array.isArray(d.stockBasis) ? d.stockBasis : {};
    d.stockBasis={cons:{},ammo:{}};
    for(const kind of ['cons','ammo']){
      const bag=kind==='cons'?d.backpack:d.ammo;
      for(const [key,qty] of Object.entries(bag||{})){
        if(!Number.isSafeInteger(qty)||qty<=0)continue;
        const unit=stockReference(kind,key,level,legacy);
        if(!unit)continue;
        const old=ledger[kind]?.[key];
        let rows=Array.isArray(old)?old.filter(b=>b&&Number.isSafeInteger(b.n)&&b.n>0&&Number.isSafeInteger(b.unit)&&b.unit>0).map(b=>({n:b.n,unit:Math.min(b.unit,stockReference(kind,key,level))})):[];
        const count=stockCount(rows);
        if(count>qty)rows=splitStock(rows,count-qty).rest;
        if(count<qty)appendStock(rows,{n:qty-count,unit});
        d.stockBasis[kind][key]=rows;
      }
    }
    return d.stockBasis;
  }
  function stockQuote(d,kind,key,n) {
    syncStockBasis(d);
    if(!Number.isSafeInteger(n)||n<=0||!['cons','ammo'].includes(kind))return null;
    const rows=d.stockBasis[kind][key]||[];
    if(stockCount(rows)<n)return null;
    const {taken}=splitStock(rows,n);
    return {basis:taken,unit:Math.floor(taken.reduce((a,b)=>a+b.n*b.unit,0)/n)};
  }
  function takeStock(d,kind,key,n) {
    const quote=stockQuote(d,kind,key,n);if(!quote)return null;
    const bag=kind==='cons'?d.backpack:d.ammo;
    bag[key]-=n;
    const rest=splitStock(d.stockBasis[kind][key],n).rest;
    if(rest.length)d.stockBasis[kind][key]=rest;
    else delete d.stockBasis[kind][key];
    return quote;
  }
  function returnStock(d,kind,key,n,basis) {
    if(!Number.isSafeInteger(n)||n<=0||!['cons','ammo'].includes(kind))return false;
    const H=typeof Hero !== 'undefined' ? Hero : require('./hero.js');
    const current=stockReference(kind,key,H.levelOf(d.xp||0).level);
    if(!current)return false;
    syncStockBasis(d);
    const rows=d.stockBasis[kind][key]||(d.stockBasis[kind][key]=[]);
    const valid=Array.isArray(basis)&&basis.every(b=>b&&Number.isSafeInteger(b.n)&&b.n>0&&Number.isSafeInteger(b.unit)&&b.unit>0)&&stockCount(basis)===n;
    for(const b of valid?basis:[{n,unit:stockReference(kind,key,1,true)}])appendStock(rows,{n:b.n,unit:Math.min(b.unit,current)});
    const bag=kind==='cons'?(d.backpack||(d.backpack={})):(d.ammo||(d.ammo={}));
    bag[key]=(bag[key]||0)+n;
    return true;
  }


  // Среднее время продажи (мин) при цене price и справедливой fair. Infinity — не купят.
  function meanMinutes(price, fair) {
    const r = price / Math.max(1, fair);
    if (r >= NEVER) return Infinity;
    return BASE_MIN * Math.max(0.15, Math.pow(r, 3));
  }
  const etaText = (price, fair) => {
    const m = meanMinutes(price, fair);
    if (!isFinite(m)) return _t("слишком дорого — не купят");
    if (m < 5) return _t("купят почти сразу");
    if (m < 30) return _t("обычно за {0} мин", [Math.round(m)]);
    if (m < 120) return _t("около часа и дольше");
    return _t("долго — несколько часов");
  };

  function makeLot(kind, key, n, price, fair, entry, now = Date.now()) {
    return { id: 'lot' + now.toString(36) + Math.floor(Math.random() * 1e6).toString(36), kind, key, n, price, fair, listedAt: now, checkedAt: now, entry: entry || null };
  }

  // Проверка лотов за прошедшее время: каждый может быть куплен (экспоненциальное ожидание).
  // Возвращает { sold, left }. rand — для тестов.
  function tick(lots, now = Date.now(), rand = Math.random) {
    const sold = [], left = [];
    for (const lot of lots) {
      const dt = Math.max(0, (now - (lot.checkedAt || lot.listedAt)) / 60000);
      lot.checkedAt = now;
      const mean = meanMinutes(lot.price, lot.fair);
      const p = isFinite(mean) ? 1 - Math.exp(-dt / mean) : 0;
      if (dt > 0 && rand() < p) sold.push(lot); else left.push(lot);
    }
    return { sold, left };
  }

  return { FEE, MAX_LOTS, BASE_MIN, NEVER, PRICE_STEPS, fairUnit, fee, meanMinutes, etaText, makeLot, tick, stockReference, syncStockBasis, stockQuote, takeStock, returnStock };
})();

if (typeof module !== 'undefined') module.exports = Market;
