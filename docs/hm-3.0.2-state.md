# Состояние разработки: релиз 3.0.2 (кандидат)

Дата обновления: 24.12.2026.
Ветка: `integration/hm-3.0.2` (создана от `origin/fix/hm-live-revision-audit` @ `5dba5e4`).
`main` не изменялся и не сливался с интеграционной веткой.

## Этап 1: аккаунты, wip_auth и `/online/` (выполнен, коммит `8966d0f`)

Подробный разбор, порядок установки и обязательные проверки на VPS — в
`docs/hm-accounts-3.0.2.md`.

- **Единая база аккаунтов.** `wip_auth` остаётся единственной базой входа; добавлена только
  добавочная таблица `identity_v1.consents` (`ops/database-v1.sh`, `ops/accounts-consent-v1.sql`).
  Автослияния, удаления аккаунтов и изменений `cloud_v1.saves` нет.
- **Согласие выключено по умолчанию.** `WIP_CONSENT_VERSION` действует только вместе с
  `WIP_LOGIN=1`; без настроенной версии OTP-вход работает по-старому. При включённой версии
  `verify` без `consent:{accepted:true,version}` возвращает `400 consent_required`, не погашая код;
  согласие хранится с уникальностью `(account_id, kind, version)`.
- **Выход и сессии.** Добавлен `POST /api/v1/logout` с проверкой Origin, отзывом сессии и очисткой
  `__Host-wip`; `/api/v1/status` сообщает `consentVersion`, только когда он включён; `/api/v1/devices`
  отдаёт владельцу сессии последнюю версию согласия.
- **Клиент и UI.** Добавлены общий `js/hm-account-client.js` и диалог «Аккаунт»
  `js/hm-online-account.js` (устройства, отзыв, выход, согласие). `network-lobby.html`,
  `js/hm-network-lobby-ui.js` и `ops/hm005/hm-network-lobby-ui.js` переведены на общий клиент и
  серверный logout; различие production-переопределений сохранено (`form.hidden=true`, путь боя).
- **Сборка и установка.** `ops/hm005/package.cjs` и `tools/hm-online-build.py` включают новые файлы и
  переписывают ссылки на общий клиент аккаунтов на `/online/`. `ops/hm005/install.sh` проверяет
  новые файлы и разметку согласия. Новый `ops/online-accounts-install.cjs` обновляет backend
  `/opt/wip-accounts-1` и сокеты `wip-id-*`/`wip-api-*` без привязки к старым релизам
  `2.9.8`/`1.1.3`, сохраняет drop-in и при ошибке восстанавливает файлы из резервной копии.
- **Админка 004.** Контрактные проверки подтверждают: `/api/analytics/players` не отдаёт email и
  `account_id`, прямой доступ к `wip_auth` из `hm_analytics_app` не выдаётся.

## Этап 2: правки 006/007, единая арена и охват админки (выполнен, отдельный коммит)

- **Патчи 006/007 из архива.** Исходники `HM-ONLINE-PATCH-006` и `HM-ONLINE-PATCH-007` только
  прочитаны (архивы в `C:\Games\HM-patches` не менялись); их shell-установщики не запускались.
  Исправления перенесены в исходники репозитория и сборщик пакета 005:
  - 006: незавершённый OTP-вход хранится в `sessionStorage` (`hm-arena-auth-pending-v1`,
    `{challenge,email,at}`, 15 минут), восстанавливается после перезагрузки и при `401` без
    challenge, очищается при сбросе/успешном verify/загрузке героя/выходе; текст `401` зависит от
    наличия challenge.
  - 007: валидный `#invite=<32 hex>` хранится в `hm007-invite`, кнопка возврата из игры в
    `ops/hm005/campaign.js` (и `js/hm-campaign.js`) передаёт его арене, успешный `accept` и вход
    очищают приглашение; при отсутствии героя UI читает `GET /api/v1/save` и различает «нет
    сохранения» / «сохранение N есть, но герой не виден» / недоступность, не меняя прогресс;
    периодическая синхронизация не запускается, пока видима форма входа (`login.hidden`).
- **Единый публичный вход `/online/`.** `network-lobby.html` и оба UI-клиента перенаправляют со
  старых pathname на `/online/arena.html` с сохранением hash; возврат из боя и приглашения ведут
  на `/online/arena.html`, `#hm-arena` в `js/boot.js` — на `/online/battle.html#hm-arena`; ссылки в
  `js/en.js`, `js/screens.js`, `js/hm-network-lobby.js` обновлены. `js/hm-campaign.js` заменён
  единым облачным клиентом без `/qa/hm/campaign` (динамически грузит `/online/game.js?hm007`);
  соответствующие production-переопределения 005 сохранены.
- **Админка покрывает все зарегистрированные аккаунты ХМ.** `ops/hm004/sync.sh` читает все
  `identity_v1.accounts` через `LEFT JOIN identity_v1.sessions ... game='hm'`; аккаунты без
  сессии/персонажа/сохранения появляются с nullable `first_session`, существующие даты не
  затираются пустыми/более поздними. В `ops/hm004/hm-analytics-http.cjs` и
  `ops/hm005/hm-analytics-http.cjs` `/api/analytics/players` соединяет персонажа по
  `p.account_id::text`. Тексты обзора в обоих `admin.js` обновлены; персональные данные и прямой
  доступ к `wip_auth` по-прежнему отсутствуют.
- **Сборка и установка.** `ops/hm005/package.cjs`/`package.py` помечают `/online/*.js` и
  `presence.js` меткой `?hm007`; `ops/hm005/install.sh` проверяет `return-game`, маркеры
  pending/invite, `?hm007` и сравнивает отданный `/online/hm-network-lobby-ui.js` со сборкой.
- **Тесты.** Добавлен `tests/hm-accounts-stage2.test.cjs` (6 поведенческих/контрактных тестов,
  включая исполнение обоих UI-клиентов в VM с заглушками DOM/fetch); обновлены
  `tests/hm-accounts-stage1.test.cjs`, `tests/hm-production-contract.test.cjs`,
  `tools/tests-list.json` и `.github/workflows/accounts-stage.yml`.

## Что уже сделано (базовый кандидат 3.0.2)

- **3.0.1 (подготовка):** исправлены переводы в разделе «О разработчиках»; ссылка «Бой на арене» вынесена из блока тестового режима в отдельный элемент с пояснением, что сетевой бой идёт на персонажах без рейтинга и наград (`js/screens.js`, `js/en.js`).
- **Серверные сохранения и онлайн-арена 005:** `ops/hm005/` содержит установщик, схему `hm_arena`, production-точку входа `hm-live.cjs`, транзакционные строки `hm-authoritative-pg-rows.cjs`, матчмейкинг с приглашениями/реваншем/историей и production-клиент `campaign.js`, `presence.js`, `hm-network-lobby*.js`.
- **Рекорд онлайна и метки в админке:** `hm_arena.online_peak` обновляется в `hm_arena.touch()`; `hm-analytics-summary.cjs` отдаёт `peakOnline` (или `null` на старой схеме) и сохраняет честные нули; `admin.js` показывает новые метрики и позволяет редактировать метки героя через `tags_change`.
- **Окружение аналитики 004:** установщик 004 добавляет drop-in `/etc/systemd/system/hm-analytics.service.d/004.conf` с `HM_ANALYTICS_DB=wip_hm` и `HM_ANALYTICS_DB_USER=hm_analytics_app`, проверяет итоговое окружение до запуска сервиса; откат удаляет drop-in. `ops/hm004/hm-analytics-service.cjs` и раньше явно подключался к `wip_hm`, поэтому уже установленные панели продолжают работать.
- **Устойчивость production-кода:** `hm-live.cjs` и `hm-authoritative-pg-rows.cjs` находят локальные модули и в репозитории, и в собранном пакете; `finish()` пропускает событие, если персонаж ещё не привязан, не откатывая результат матча; `heroHandler` безопасно обрабатывает отсутствие кампании или имени.
- **Сборка пакета без Python:** добавлен `ops/hm005/package.cjs` — Node-аналог `package.py`, собирающий `online/`, `core/`, `admin.js`, `schema.sql`, `install.sh`, `rollback.sh`, `service.conf` и проверяющий синтаксис через `process.execPath`.
- **Тесты:** добавлен `tests/hm-production-contract.test.cjs` и включён в `tools/tests-list.json`.
- **Версия-кандидат:** `package.json`, `package-lock.json`, `js/version.js`, `index.html`, `hero.html`, `README.md`, `HANDOFF.md`, `js/whatsnew.js`, `js/en.js`, `docs/design.md` обновлены на 3.0.2; в `HANDOFF.md` добавлены последовательные разделы 3.0.1 и 3.0.2.

## Выполненные локальные проверки

Запускались 22–24.12.2026 на Node v26.15.1 (`C:\Program Files\nodejs\node.exe`), без VPS и без браузера:

- `node --test tests/hm-accounts-stage1.test.cjs` — 8/8.
- `node --test tests/hm-accounts-stage2.test.cjs` — 6/6 (оба UI-файла в VM: pending OTP, `/api/v1/save`, invite, редирект; плюс контракты сборщиков/установщика).
- `node --test tests/hm-production-contract.test.cjs` — 7/7: `finish()`, `card()`, сводка `peakOnline`, HTTP-права и команды, контракты схемы/админки/скриптов 004/005, сборка пакета с `?hm007` и загрузка модулей.
- `node --test server/accounts/sync.test.mjs server/accounts/binding.test.cjs` — 16/16.
- `node tests/syntax.test.js` — JS и CSS без ошибок; `node --check` изменённых JS/CJS и тестов — без ошибок; `git diff --check` — чисто.
- `bash -n` для `ops/hm004/install.sh`, `ops/hm004/rollback.sh`, `ops/hm004/sync.sh`, `ops/hm005/install.sh`, `ops/hm005/rollback.sh` — синтаксис корректен (ранее, на 22.12.2026, на машине с bash).
- `node ops/hm005/package.cjs . <временный каталог>` — пакет собирается (90 скриптов, 19 стилей), `node --check` всех JS проходит; серверные модули `hm-live.cjs`, `hm-authoritative-pg-rows.cjs`, `hm-authoritative-matchmaking.cjs` загружаются из собранного дерева с заглушкой `pg`.

## Что не проверено и остаётся обязательным до релиза

- **Реальный VPS не затрагивался.** Установка 004/005, миграция `wip_hm`, drop-in systemd, права PostgreSQL, `hm-analytics.service`, Nginx и HTTPS на `admin.wipgame.ru` не проверялись. Установщики 006/007 из архива не запускались.
- **Браузерная проверка не выполнялась:** Playwright и `node_modules` в окружении отсутствуют. Нужно вручную/в браузере проверить `/online/`: вход, восстановление незавершённого OTP после перезагрузки, создание/загрузку героя, состояния `/api/v1/save` при отсутствии героя, сохранение и конфликт ревизий, приглашение друга и перенос хэша через игру/арену, очередь, реконнект, историю, полноэкранный режим на телефоне.
- **`package.py` не запускался:** Python в окружении недоступен (заглушка Windows Store). Node-сборщик `package.cjs` проверен; при необходимости сверить вывод с `package.py` на машине с Python. `bash -n` для текущих правок локально не запускался (нет bash); shell-скрипты проверены контрактным тестом.
- **Сеть и GitHub:** push ветки и создание PR выполняются отдельно; слияние с `main` запрещено без отдельного согласования.
- После установки на VPS проверить: `systemctl show hm-analytics.service -p Environment` содержит `HM_ANALYTICS_DB=wip_hm`; `/qa/hm/hero` отвечает 401 без cookie; `/api/v1/save` отвечает 401 без сессии; `/qa/hm/campaign` отвечает 410; `/network-lobby.html` перенаправляет на `/online/arena.html`; админка отдаёт 403 без входа и показывает аккаунты без сессии/персонажа; записи `hm_arena.results` и два `battle_end` появляются после тестового боя; `online_peak` растёт при presence.

## Решения по веткам и патчам

- **PR #106 `refactor/shared-board-surface`** — крупный рефакторинг игрового поля (14 файлов, вынос в `js/board-surface.js`); не включался в 3.0.2, чтобы не смешивать релиз онлайн-контура с переработкой клиента. Рассмотреть отдельно после релиза.
- **PR #114 `feat/promo-game-link`** — по содержанию уже присутствует в интеграционной ветке: `js/mapview.js` содержит `promoUrl = 'https://wipgame.ru/about'` и пункт `mm-promo`; отдельный cherry-pick не нужен.
- **PR #119 `fix/pvp-session-ownership`** — относится к старому relay-PvP (`server/src/live.js`), не к HM-арене; не интегрировался.
- **PR #133 `qa/authoritative-live-adapter`** — старый QA-контур; последние коммиты с новой графикой/эффектами не входят в 3.0.2 и не интегрировались.
- **Патчи 006 и 007** — найдены в архиве `C:\Games\HM-patches` (`HM-ONLINE-PATCH-006/007`); исходники прочитаны без изменения архивов, исправления перенесены в исходники этапа 2 и сборщик пакета. Отдельные старые installer-скрипты не применялись, потому что рассчитаны на прежний каталог `/opt/wip-hm-network/web-*`.

## Следующие шаги

1. Опубликовать ветку `integration/hm-3.0.2` и открыть итоговый PR (не сливать с `main`).
2. На тестовом/рабочем VPS по согласованию выполнить установку с резервными копиями и проверить пункты выше; при ошибке использовать напечатанную установщиком команду отката.
3. Провести браузерный сценарий боя двух игроков на телефоне и компьютере, проверить сохранения, приглашения, восстановление входа и админку.
4. Только после успешной проверки на VPS снять пометку «кандидат» и объявить релиз 3.0.2 выпущенным.
