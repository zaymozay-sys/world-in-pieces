/* Post-battle fitting. Only the exact instances earned by this result are offered. */
const LootCompare = (() => {
  function stats(gear) {
    const level = Profile.level();
    const f = Combat.heroPreview(Hero.baseHp(level), Hero.dmgMult(level), Profile.totalStats(gear), Profile.data.testX10 ? 10 : 1);
    return { ...f.stats, health: f.max, power: Combat.basePower(f), defense: Combat.armorOf(f) };
  }
  function preview(uid, slot) {
    const entry = Profile.item(uid);
    if (!entry || Profile.equippedUid(uid)) return { error: _t('Вещь недоступна') };
    const gear = Profile.gear();
    const check = Gear.canEquip(gear, entry, slot, Profile.data.faction, Profile.level());
    if (!check.ok) return { error: check.reason };
    const next = Gear.equip(gear, entry, slot);
    if (Gear.totalCost(next) > Profile.budget()) return { error: _t('Превышен лимит снаряжения') };
    const removed = Gear.SLOTS.filter(s => gear[s] && gear[s] !== next[s]).map(s => gear[s]);
    const loadout = Object.fromEntries(Gear.SLOTS.map(s => [s, next[s]?.uid || null]));
    const stash = [...(Profile.data.stash || [])].map(id => id === uid ? null : id);
    for (const old of removed) {
      if (stash.includes(old.uid)) continue;
      const i = stash.indexOf(null);
      stash[i < 0 ? stash.length : i] = old.uid;
    }
    return { before: stats(gear), after: stats(next), removed, loadout, stash };
  }
  function save({ loadout, stash }) {
    const d = Profile.data, prior = { loadout: d.loadout, stash: d.stash };
    Object.assign(d, { loadout, stash });
    try {
      if (Profile.isSandbox() || Profile.save()) return true;
    } catch { /* Restore the exact previous layout below. */ }
    Object.assign(d, prior);
    return false;
  }
  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  }
  function button(label, fn) {
    const b = node('button', label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  const title = entry => {
    const it = Gear.item(entry);
    return it.name + ' · ' + Tiers.get(it.tier).name + (entry.plus ? ' +' + entry.plus : '');
  };
  function mount(panel, ids, commit = save) {
    const pending = new Set(ids);
    const box = node('div', '', 'loot-fit');
    const status = node('div', '', 'fit-status');
    status.setAttribute('role', 'status');
    panel.querySelector('.to-map').before(box);
    const fmt = n => String(Math.round(n * 100) / 100);
    function draw() {
      box.replaceChildren(status);
      for (const uid of pending) {
        const entry = Profile.item(uid);
        if (!entry || Profile.equippedUid(uid)) continue;
        const it = Gear.item(entry);
        const card = node('section', '', 'fit-card');
        card.append(node('strong', _t('Добыча') + ' · ' + title(entry)));
        const slots = Gear.SLOTS.filter(s => Gear.fits(s, it.type));
        if (!slots.length) continue;
        const select = node('select');
        select.setAttribute('aria-label', _t('Куда надеть'));
        for (const s of slots) select.add(new Option(Gear.SLOT_NAMES[s], s));
        select.value = slots.find(s => !Profile.gear()[s] && !preview(uid, s).error) || slots[0];
        if (slots.length > 1) card.append(select);
        const body = node('div');
        card.append(body);
        function update() {
          const slot = select.value, plan = preview(uid, slot);
          body.replaceChildren();
          if (plan.error) { body.append(node('p', plan.error)); return; }
          body.append(node('p', _t('Сейчас') + ' · ' + (plan.removed.map(title).join(' + ') || _t('Свободная ячейка'))));
          const grid = node('div', '', 'fit-grid');
          for (const label of [_t('Герой'), _t('Было'), _t('Станет'), 'Δ']) grid.append(node('b', label));
          let changed = false;
          for (const [key, name] of Object.entries(Gear.STAT_NAMES)) {
            const a = plan.before[key] || 0, b = plan.after[key] || 0, delta = Number(fmt(b - a));
            if (!delta) continue;
            changed = true;
            grid.append(node('span', name), node('span', fmt(a)), node('span', fmt(b)), node('b', (delta > 0 ? '+' : '') + fmt(delta), delta > 0 ? 'gain' : 'loss'));
          }
          body.append(changed ? grid : node('p', _t('Характеристики героя не изменятся')));
          const wear = button(_t('Надеть'), () => {
            if (!pending.has(uid) || !panel.contains(wear)) return;
            const current = preview(uid, slot);
            if (current.error || JSON.stringify(current) !== JSON.stringify(plan)) { update(); return; }
            if (!commit(current)) {
              status.textContent = _t('Не удалось сохранить. Вещь осталась в сумке. Проверьте профиль.');
              return;
            }
            pending.delete(uid);
            status.textContent = _t('Надето') + ' · ' + title(entry);
            draw();
          });
          wear.className = 'fit-wear';
          body.append(wear);
        }
        select.onchange = update;
        update();
        card.append(button(_t('Оставить в сумке'), () => { pending.delete(uid); card.remove(); }));
        box.append(card);
      }
    }
    draw();
  }
  return { mount, preview };
})();
