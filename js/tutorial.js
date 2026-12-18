if (typeof _t === 'undefined' && typeof require === 'function') require('./i18n.js'); // i18n
/* Обучение у Бобра-хранителя (версия 1.2.5).

   Три части: (1) знакомство на карте, (2) учебный бой против самого Бобра — по шагам, с подсветкой нужных
   кнопок и камней, (3) экскурсия по деревне. Каждый шаг ждёт либо «Далее», либо действия игрока (ход, заклинание,
   приём, победа). Бобёр в учебном бою не бьёт в ответ и не может пасть раньше последнего шага.
   Состояние — Profile.data.tutorial = { done, step }. Пропустить можно в любой момент; пройти заново —
   в Библиотеке (вкладка «Бобёр»). Награда за первое прохождение — 100 монет и 2 Эликсира жизни. */

const Tutorial = (() => {
  let box = null, idx = -1, active = false, hlEls = [];
  const name = () => (Profile.data.name ? Profile.data.name : _t("путник"));
  const gemName = () => ({ sapphire: _t("синие сапфиры"), ruby: _t("красные рубины"), emerald: _t("зелёные изумруды"), onyx: _t("чёрный обсидиан") }[playerFaction().gem] || _t("родные камни"));

  // ---------- шаги ----------
  // phase: 'map' | 'battle' | 'village'. wait: 'next' | 'move' | 'cast' | 'lightning' | 'ability' | 'win' | 'map'.
  // target: CSS-селектор (или функция) для подсветки; enter(): что сделать при входе в шаг.
  const STEPS = [
    // 1.5.4: быстрый старт — новичок сразу в учебном бою; народ выбирается после первой победы, экскурсию по деревне
    // заменили подсказки при первом входе в каждое здание (Screens, TIPS).
    { phase: 'map', text: () => _t("Здравствуй, {0}! Я Бобёр-хранитель. Великое Сердце Грани разбилось, и его осколки стали волшебными камнями — ими здесь и сражаются. Давай сразу попробуем: в учебном бою проиграть нельзя, а я подскажу каждый шаг.", [name()]), nextLabel: _t("В учебный бой"), next: () => MapView.startTraining('beaver', 1) },

    { phase: 'battle', wait: 'move', cells: true, text: _t("Это поле боя: 36 волшебных камней, ты слева, я справа, ходим по очереди. Поменяй местами два подсвеченных камня: нажми на один, затем на соседний (или проведи по нему пальцем) — соберутся три чёрных обсидиана. Запомни главное: <b>урон наносит только обсидиан</b> (чёрный куб).") },
    { phase: 'battle', target: '#fighter-right .hpbar, .fighter.left .counters', text: _t("Видишь, у меня убавилось здоровья! Синие, красные и зелёные камни урона не наносят — они копятся для магии. Счётчики видны у твоего портрета.") },
    { phase: 'battle', wait: 'cast', kinds: ['fire', 'square'], target: 'button.magic.fire, button.magic.square', enter: () => giveStones(12), text: _t("Дарю тебе по 12 камней каждого цвета: это книга заклинаний, у каждого своя цена. «Огненный крест» сжигает камни крестом в области 5×5, не пополняя копилку. «Захват» собирает камни квадратом 3×3 и усиливает урон вызванных им каскадов на 25%. Выбери одно из них и нажми на клетку поля.") },
    { phase: 'battle', wait: 'win', target: 'button.magic.strike', enter: () => { giveStones(8); weakenBeaver(); },
      text: _t("Ещё один точный ход — и я признаю поражение. Собери обсидиан или примени «Удар» — он бьёт на величину твоей текущей Силы (минимум 1). В обычных боях победа приносит опыт, монеты, ресурсы и иногда вещи. Учебный бой — тренировка без добычи.") },
    { phase: 'battle', wait: 'map', target: '.overlay .to-map', text: _t("Победа! Нажми «На карту» — покажу деревню.") },

    { phase: 'village', wait: 'faction', enter: () => { if (Profile.data.faction) schedule(idx + 1, 300); else Screens.openFactions(true); }, text: '' },
    { phase: 'village', target: '#map-zones', text: () => { const F = playerFaction(); return _t("Ты — {0}! Твой приём «{1}» заряжается, когда ты собираешь {2}, и хода не тратит. ", [Factions.heroTitle(Profile.data.faction, Profile.data.gender) || F.name, Factions.abilityFor(F).name, gemName()]) + _t("Теперь в путь! Кружки с цифрой — существа: цифра и цвет — их уровень, чем дальше от деревни, тем сильнее. Начни с крыс, ежей и гадюк у частокола. В каждом здании деревни при первом входе я оставил короткую подсказку. За обучение — 100 монет и 2 Эликсира жизни. В обычном бою можно не торопиться: таймера хода нет. До 10 побед «Подсказка» показывает ход, «Отступить» возвращает на карту. Удачи!"); }, nextLabel: _t("Начать игру") },
  ];

  const cur = () => STEPS[idx];
  // 1.2.9: «учебный бой» — только пока на поле настоящий Бобёр-тренер; иначе обучение не трогает обычные бои.
  const inBattle = () => active && cur() && cur().phase === 'battle'
    && typeof fighters !== 'undefined' && fighters.right && fighters.right.monsterId === 'beaver';
  const inMapMode = () => typeof document !== 'undefined' && !document.body.classList.contains('mode-battle');
  let pending = null;                      // отложенный переход к следующему шагу (после действия игрока)
  const firstIdx = (phase) => STEPS.findIndex((x) => x.phase === phase);
  const waitIdx = (w) => STEPS.findIndex((x) => x.wait === w);

  // ---------- помощники для боя ----------
  // Ждёт, пока поле успокоится (ход Бобра, осыпание камней), и только тогда выполняет fn.
  function whenIdle(fn, tries = 40) {
    if (!inBattle()) return;
    if (typeof busy !== 'undefined' && (busy || turnSide !== 'left') && tries > 0) { setTimeout(() => whenIdle(fn, tries - 1), 150); return; }
    fn();
  }
  function giveStones(n) {
    const f = fighters.left;
    for (const t of MAGIC_TYPES) f.counts[t] = Math.max(f.counts[t], n);
    renderCounters('left');
    renderMagic();
  }
  function weakenBeaver() {
    const e = fighters.right;
    e.hp = Math.min(e.hp, 1);                     // любой удар или обсидиан добьёт
    renderFighters();
  }
  // До последнего шага Бобёр не падает: здоровье не ниже половины.
  function guardBeaver() {  // вызывается и из checkEnd — до проверки победы
    if (!inBattle() || cur().wait === 'win' || !fighters.right) return;
    const e = fighters.right;
    if (e.hp < e.max * 0.5) { e.hp = Math.round(e.max * 0.5); renderFighters(); }
  }

  // Учебное поле: внизу два обсидиана и третий над соседней клеткой — первый ход наверняка соберёт обсидиан.
  let planted = null;
  function plantBoard() {
    if (!inBattle()) return;
    const ON = GEM_TYPES.indexOf('onyx'), other = GEM_TYPES.indexOf('sapphire');
    for (let attempt = 0; attempt < 400; attempt++) {
      const typ = Array.from({ length: N * N }, () => Math.floor(Math.random() * GEM_TYPES.length));
      const set = (r, c, t) => { typ[r * N + c] = t; };
      set(N - 1, 0, ON); set(N - 1, 1, ON); set(N - 2, 2, ON); set(N - 1, 2, other);
      if (Engine.bonusMap(typ)) continue;                                   // готовых линий быть не должно
      const t2 = typ.slice(); [t2[(N - 2) * N + 2], t2[(N - 1) * N + 2]] = [t2[(N - 1) * N + 2], t2[(N - 2) * N + 2]];
      if (!Engine.bonusMap(t2)) continue;
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const t = typ[r * N + c];
        grid[r][c] = { type: GEM_TYPES[t], ti: t, value: 1, el: null };
      }
      planted = [{ r: N - 2, c: 2 }, { r: N - 1, c: 2 }];
      return;
    }
  }

  // ---------- новая раскладка боя на телефоне ----------
  const dockMenuShown = () => { if (document.querySelector('#splash:not(.hide)')) return false; const m = document.getElementById('dock-menu'); return !!(m && m.getBoundingClientRect().height); };
  const dockText = (t) => typeof t === 'string' && dockMenuShown() && !document.body.classList.contains('old-dock')
    ? t.replace('кнопка «Подсказка» внизу', 'кнопка «Подсказка» в меню ☰ слева вверху').replace('the Hint button below', 'the Hint button in the ☰ menu at the top left')
    : t;

  // ---------- подсветка ----------
  function clearHl() {
    for (const el of hlEls) el.classList.remove('coach-hl', 'coach-cell');
    hlEls = [];
    if (typeof MapView !== 'undefined' && MapView.coachRing) MapView.coachRing(null);
  }
  function highlight() {
    clearHl();
    if (!active) return;
    const s = cur();
    if (!s) return;
    if (s.cells && planted && typeof grid !== 'undefined') {
      for (const p of planted) { const t = grid[p.r] && grid[p.r][p.c]; if (t && t.el) { t.el.classList.add('coach-cell'); hlEls.push(t.el); } }
    }
    if (s.target) for (const el of document.querySelectorAll(s.target)) { el.classList.add('coach-hl'); hlEls.push(el); }
    // Новая раскладка боя на телефоне: «Подсказка» спрятана в кнопке ☰ слева вверху — подсвечиваем её вместо скрытой кнопки.
    if (s.target && dockMenuShown()) {
      const tiny = hlEls.filter((el) => el.getBoundingClientRect().height < 12);
      if (tiny.length && tiny.length === hlEls.length) {
        for (const el of tiny) el.classList.remove('coach-hl');
        hlEls = [];
        const m = document.getElementById('dock-menu'); m.classList.add('coach-hl'); hlEls.push(m);
        const pe = box && box.querySelector('p'); if (pe) pe.innerHTML = dockText(pe.innerHTML);
      }
    }
    if (s.building && typeof MapView !== 'undefined' && MapView.coachRing) MapView.coachRing(s.building);
    place();
    // 2.5.0: поле боя встаёт на место позже первого кадра — повторная проверка, чтобы окно не закрывало подсвеченные камни (малые телефоны)
    if (typeof requestAnimationFrame === 'function') { requestAnimationFrame(place); setTimeout(() => { if (active) place(); }, 500); }
  }
  // Окно реплики не должно закрывать то, что показываем: цель в нижней части экрана — окно сверху, иначе снизу.
  function place() {
    if (!box) return;
    // В бою окно по умолчанию сверху (внизу кнопки «Подсказка», «Отступить» и ранец), на карте — снизу;
    // если подсвеченное оказалось на той же стороне — окно переезжает на другую.
    const mid = hlEls.map((el) => el.getBoundingClientRect()).filter((r) => r.height && r.height < innerHeight * 0.6).map((r) => (r.top + r.bottom) / 2);
    // 1.8.4: на стоячем телефоне окно по умолчанию внизу (над полем сверху — карточки героев и враг, их нельзя закрывать);
    // наверх оно переезжает, только если подсвеченное лежит под нижним окном.
    const phonePortrait = cur() && cur().phase === 'battle' && innerWidth < 600 && innerHeight > innerWidth;
    const lowHit = phonePortrait && hlEls.some((el) => { const r = el.getBoundingClientRect(); return r.height && r.height < innerHeight * 0.6 && r.bottom > innerHeight - (box.offsetHeight || 190) - 16; });
    const top = phonePortrait ? lowHit : cur() && cur().phase === 'battle'
      ? !mid.some((y) => y < innerHeight * 0.4)
      : mid.some((y) => y > innerHeight * 0.55);
    box.classList.toggle('at-top', top);
  }

  // ---------- окно реплики ----------
  function portrait() {
    return (typeof Art !== 'undefined' && Art.hasNpc('beaver-library')) ? Art.npcPortrait('beaver-library')
      : '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#241d15"/><ellipse cx="50" cy="60" rx="30" ry="26" fill="#8a6a42"/><circle cx="38" cy="52" r="9" fill="none" stroke="#e3c98a" stroke-width="2"/><circle cx="62" cy="52" r="9" fill="none" stroke="#e3c98a" stroke-width="2"/></svg>';
  }
  // 2.3.9: видимость подсказки дублируется классом body.coach-on. Раньше строку цели прятало правило body:has(.coach…),
  // а :has на body заставляет браузер пересчитывать стили ВСЕЙ страницы (30 тысяч элементов карты) при любой вставке узла.
  function coachShown(on) { if (box) box.hidden = !on; document.body.classList.toggle('coach-on', !!(on && box)); }

  function render() {
    if (!active) { coachShown(false); clearHl(); return; }
    const s = cur();
    // На карте и в деревне окно прячется, пока идёт обычный бой (оно вернётся при возврате на карту).
    if (s && s.phase !== 'battle' && !inMapMode()) { coachShown(false); clearHl(); return; }
    if (s && s.wait === 'faction') { coachShown(false); clearHl(); return; }   // 1.5.4: ждём выбора народа
    if (!box) {
      box = document.createElement('div');
      box.className = 'coach';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', _t("Обучение"));
      document.body.appendChild(box);
      box.addEventListener('click', onClick);
    }
    const shownStep = (x) => !hiddenStep(x) && x.wait !== 'faction', total = STEPS.filter(shownStep).length, shown = STEPS.slice(0, idx + 1).filter(shownStep).length, text = dockText(typeof s.text === 'function' ? s.text() : s.text);
    const waiting = s.wait && s.wait !== 'next';
    box.className = 'coach coach-' + s.phase;
    coachShown(true);
    box.innerHTML = _t("<span class=\"coach-portrait\">{0}</span>\n      <div class=\"coach-body\"><b class=\"coach-name\">Бобёр-хранитель <small>{1} / {2}</small></b>\n        <p>{3}</p>\n        <div class=\"coach-act\">\n          {4}\n          <button type=\"button\" class=\"coach-skip\" data-coach=\"skip\">Пропустить обучение</button>\n        </div></div>", [portrait(), shown, total, text, waiting ? _t("<span class=\"coach-wait\">Жду твоего действия…</span>") : `<button type="button" class="primary" data-coach="next">${s.nextLabel || _t("Далее")}</button>`]);
    setTimeout(highlight, 60);
  }
  function onClick(e) {
    const b = e.target.closest('button[data-coach]');
    if (!b) return;
    if (b.dataset.coach === 'skip') {
      // 1.9.10: случайное касание рядом с окном не должно обрывать обучение — нужно подтвердить вторым нажатием
      if (b.dataset.armed !== '1') {
        b.dataset.armed = '1'; b.dataset.label = b.textContent; b.textContent = _t("Точно пропустить? Нажмите ещё раз");
        setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = b.dataset.label; } }, 4000);
        return;
      }
      // При пропуске до создания героя сначала возвращаемся на карту:
      // иначе окно выбора народа открывалось поверх учебного боя.
      if (inBattle() && !Profile.data.faction) {
        return whenIdle(() => {
          finish(false);
          MapView.returnFromBattle(typeof over !== 'undefined' && over && fighters.right.hp <= 0 ? 'win' : 'flee');
        });
      }
      return finish(false);
    }
    const s = cur();
    if (s.next && !inMapMode()) return;      // «В учебный бой» — только с карты, не посреди обычного боя
    go(idx + 1);                 // сначала шаг вперёд: бой, запущенный в next(), уже видит фазу «battle»
    if (s.next) s.next();
  }
  // Здания, ещё закрытые по числу побед (см. unlocks.js), в обучении не показываем — о них скажет сообщение «Открыто: …»
  const hiddenStep = (s) => !!(s.building && typeof Unlocks !== 'undefined' && typeof Profile !== 'undefined' && !Unlocks.isOpen(Profile.data, s.building));
  function go(i) {
    if (!active) return;
    idx = i;
    while (idx < STEPS.length && hiddenStep(STEPS[idx])) idx++;
    if (idx >= STEPS.length) return finish(true);
    Profile.data.tutorial = Object.assign(Profile.data.tutorial || {}, { step: idx });
    Profile.save();
    const s = cur();
    if (s.enter) { try { s.enter(); } catch (err) { /* бой ещё не готов */ } }
    render();
  }

  // ---------- события игры ----------
  function schedule(i, ms) {
    clearTimeout(pending);
    pending = setTimeout(() => { pending = null; go(i); }, ms);
  }
  function event(kind, detail) {
    if (!active) return;
    guardBeaver();
    const s = cur();
    if (!s) return;
    if (kind === 'board-ready') return highlight();
    if (kind === 'battle') return render();                 // начался бой: окно на карте/в деревне прячется
    if (kind === 'map' && s.phase === 'battle') {
      // Вернулись на карту посреди учебного боя. Победа уже была («На карту» нажали сразу) — к экскурсии по деревне;
      // отступление или поражение — снова к приглашению в учебный бой.
      const won = s.wait === 'win' && typeof fighters !== 'undefined' && fighters.right && fighters.right.hp <= 0;
      clearTimeout(pending); pending = null;
      return go(s.wait === 'map' || won ? waitIdx('map') + 1 : firstIdx('battle') - 1);
    }
    if (kind === 'map') return render();
    if (pending || s.wait !== kind) return;                 // один переход на одно действие
    if (kind === 'cast' && s.kinds && !s.kinds.includes(detail)) return;
    schedule(idx + 1, kind === 'win' ? 900 : 500);
  }

  function start(force = false) {
    if (!force && Profile.data.tutorial && Profile.data.tutorial.done) return;
    active = true;
    document.body.classList.remove('no-hint');
    Profile.data.tutorial = Object.assign(Profile.data.tutorial || {}, { done: false });
    if (typeof Screens !== 'undefined' && Screens.isOpen) Screens.close();
    go(0);
  }
  function finish(completed) {
    active = false;
    clearTimeout(pending); pending = null;
    clearHl();
    coachShown(false);
    const d = Profile.data, first = !(d.tutorial && d.tutorial.rewarded);
    d.tutorial = Object.assign(d.tutorial || {}, { done: true, step: null });
    if (typeof GAME_VERSION !== 'undefined' && d.seenVersion === undefined) d.seenVersion = GAME_VERSION;   // 2.2.7: новичку «Что нового» не показываем — он не знает, что было раньше
    if (completed && first) {
      d.tutorial.rewarded = true;
      Profile.addCoins(100);
      Profile.addConsumable('potion', 2);
      if (typeof MapView !== 'undefined' && MapView.toast) MapView.toast(_t("Бобёр вручил 100 монет и 2 Эликсира жизни. В путь!"));
    }
    Profile.save();
    if (completed && first && typeof Tips !== 'undefined') {
      // 2.5.0: подсказка про боеприпас ждёт, пока закрыто окно здания (иначе она вылезала поверх Лавки/Кузницы и закрывала заголовок)
      let tries = 0;
      const fireAmmo = () => {
        const blocked = active || !inMapMode() || (typeof Screens !== 'undefined' && Screens.isOpen)
          || (typeof Inventory !== 'undefined' && Inventory.isOpen) || !!document.querySelector('.modal-back:not([hidden]), #tip-banner:not([hidden])');
        if (blocked) { if (tries++ < 20) setTimeout(fireAmmo, 3000); return; }
        if (Tips.fire(Profile.data, 'ammo')) Profile.save();
      };
      setTimeout(fireAmmo, 4500);
    }   // подсказка про боеприпас народа — на карте, не в бою
    if (typeof syncHintBtn === 'function') syncHintBtn(); // подсказка доступна до десяти побед
    if (typeof MapView !== 'undefined') MapView.renderHud();
    if (!d.faction && typeof Screens !== 'undefined') setTimeout(() => Screens.openFactions(true), 50);   // 1.5.4: пропустили обучение до выбора народа
  }
  // Перезагрузка посреди обучения — начинаем заново с первого шага (поле step сохраняется, но бой не восстановить).
  function resumeIfStarted() {
    const d = Profile.data, t = d.tutorial;
    if (t && !t.done && t.step !== null && t.step !== undefined) setTimeout(() => start(true), 900);
  }
  // Новый герой (ещё ни одной победы) — обучение начинается само.
  function maybeAutoStart() {
    const d = Profile.data;
    if (!(d.tutorial && d.tutorial.done) && !(d.wins > 0)) setTimeout(() => start(), 600);
  }
  // 1.5.4: запуск игры — продолжить начатое обучение или (новичок) сразу начать его; заставка уходит за 2 с.
  function boot() {
    const d = Profile.data, t = d.tutorial;
    if (t && t.done) return;
    if (t && t.step !== null && t.step !== undefined) return resumeIfStarted();
    if (!(d.wins > 0)) setTimeout(() => { if (!active) start(); }, 4600);   // 1.7.5: заставка с осколками идёт дольше (≈ 3,2 с + афиша)
  }

  return { _go: go, start, finish, event, resumeIfStarted, boot, plantBoard, guard: guardBeaver, maybeAutoStart, inBattle, get active() { return active; }, get planted() { return planted; }, STEPS };
})();
