# Хрупкий мир 3.1.0

Обновление установленной 3.0.9 (`a6350a79022852f04e82ef7ff257483dc2703be3`) до `aeee9679739926d47505e3580b6eaaad7f6ab332`. Выполняйте от root в Bash. Блоки 1–3 выполняются последовательно. Блок 4 нужен только для возврата к 3.0.9.

Выберите окно обслуживания без игроков. На время работ ограничьте внешний доступ к арене штатными средствами хостинга, сохранив доступ с localhost. Установщик не меняет прокси и не закрывает внешний вход самостоятельно. Дождитесь завершения боёв. Понадобятся штатные Node 24, pg, PostgreSQL, systemd, curl, tar, flock и GNU coreutils. Запрос к базе только читает число незавершённых боёв.

## 1. Предварительная проверка

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
mkdir /root/hm310-release
cd /root/hm310-release
curl -fL --retry 3 -o HM-3.1.0.tar.gz https://github.com/zaymozay-sys/world-in-pieces/releases/download/v3.1.0/HM-3.1.0.tar.gz
echo '8c8527b4d105176fd3086b228dbe1423bcd7f40af2776cec81d5a9122d7bc6e2  HM-3.1.0.tar.gz' | sha256sum -c -
tar -xzf HM-3.1.0.tar.gz
cd HM-3.1.0
sha256sum --quiet -c MANIFEST
bash update310.sh check aeee9679739926d47505e3580b6eaaad7f6ab332
echo 'check OK'
)
```

При ошибке остановитесь. Для повторной проверки в уже созданной папке пропустите mkdir, скачивание и распаковку. При неоднозначном пути укажите проверенный абсолютный каталог online третьим аргументом update310.sh в блоках 1 и 2. Не удаляйте старую копию.

## 2. Установка

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root/hm310-release
echo '8c8527b4d105176fd3086b228dbe1423bcd7f40af2776cec81d5a9122d7bc6e2  HM-3.1.0.tar.gz' | sha256sum -c -
cd HM-3.1.0
sha256sum --quiet -c MANIFEST
bash update310.sh install aeee9679739926d47505e3580b6eaaad7f6ab332
echo 'install OK'
)
```

## 3. Проверка после установки

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root/hm310-release
echo '8c8527b4d105176fd3086b228dbe1423bcd7f40af2776cec81d5a9122d7bc6e2  HM-3.1.0.tar.gz' | sha256sum -c -
cd HM-3.1.0
sha256sum --quiet -c MANIFEST
bash update310.sh verify aeee9679739926d47505e3580b6eaaad7f6ab332
echo 'verify OK'
)
```

После успешной проверки откройте доступ и проверьте вход, приглашение, бой, обновление страницы, результат и реванш на двух существующих аккаунтах. Сохраните оба каталога в /root.

## 4. Откат к 3.0.9

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root/hm310-release
echo '8c8527b4d105176fd3086b228dbe1423bcd7f40af2776cec81d5a9122d7bc6e2  HM-3.1.0.tar.gz' | sha256sum -c -
cd HM-3.1.0
sha256sum --quiet -c MANIFEST
bash update310.sh rollback aeee9679739926d47505e3580b6eaaad7f6ab332
echo 'rollback OK'
)
```

Перед откатом снова ограничьте вход и дождитесь завершения боёв. Копия хранится в /root/hm310-backup. После успешного восстановления метка ready меняется на restored. При ошибке базы или появлении активного боя откат может быть приостановлен. Не открывайте доступ до проверки состояния службы и файлов.
