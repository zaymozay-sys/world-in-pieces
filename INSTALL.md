# Хрупкий мир 3.1.1

Обновление установленной 3.1.0 (`aeee9679739926d47505e3580b6eaaad7f6ab332`) до `915cc852f568f71ee6da5eab2fd2ff90b16b8299`. Выполняйте от root в Bash. Блоки 1–3 выполняются последовательно. Блок 4 нужен только для возврата к 3.1.0.

Выберите окно обслуживания без игроков. На время работ ограничьте внешний доступ к арене штатными средствами хостинга, сохранив доступ с localhost. Установщик не меняет прокси и не закрывает внешний вход самостоятельно. Дождитесь завершения боёв. Понадобятся штатные Node 24, pg, PostgreSQL, systemd, curl, tar, flock и GNU coreutils. Перед установкой проверьте наличие резервной копии базы wip_hm. Установщик добавляет функцию hm_arena.consume_item для списания предметов, не изменяя существующие профили при установке. Каждое успешное применение создаёт новую ревизию облачного сохранения. Прежнее ограничение истории сохраняется. Откат удаляет новую функцию и возвращает файлы 3.1.0. Уже потраченные предметы не возвращаются. Не используйте update310.sh для этого обновления. Сохраните /root/hm310-backup.

## 1. Предварительная проверка

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
mkdir /root/hm311-release
cd /root/hm311-release
curl -fL --retry 3 -o HM-3.1.1.tar.gz https://github.com/zaymozay-sys/world-in-pieces/releases/download/v3.1.1/HM-3.1.1.tar.gz
echo '48394d7f67a4584afb3ad4d0faa51905b4167d93bdcdeb8d22cb6b394644bdb5  HM-3.1.1.tar.gz' | sha256sum -c -
tar -xzf HM-3.1.1.tar.gz
cd HM-3.1.1
sha256sum --quiet -c MANIFEST
bash update311.sh check 915cc852f568f71ee6da5eab2fd2ff90b16b8299
echo 'check OK'
)
```

При ошибке остановитесь. Для повторной проверки в уже созданной папке пропустите mkdir, скачивание и распаковку. При неоднозначном пути укажите проверенный абсолютный каталог online третьим аргументом update311.sh в блоках 1 и 2. Не удаляйте старую копию.

## 2. Установка

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root/hm311-release
echo '48394d7f67a4584afb3ad4d0faa51905b4167d93bdcdeb8d22cb6b394644bdb5  HM-3.1.1.tar.gz' | sha256sum -c -
cd HM-3.1.1
sha256sum --quiet -c MANIFEST
bash update311.sh install 915cc852f568f71ee6da5eab2fd2ff90b16b8299
echo 'install OK'
)
```

## 3. Проверка после установки

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root/hm311-release
echo '48394d7f67a4584afb3ad4d0faa51905b4167d93bdcdeb8d22cb6b394644bdb5  HM-3.1.1.tar.gz' | sha256sum -c -
cd HM-3.1.1
sha256sum --quiet -c MANIFEST
bash update311.sh verify 915cc852f568f71ee6da5eab2fd2ff90b16b8299
echo 'verify OK'
)
```

После успешной проверки откройте доступ и проверьте вход, приглашение, бой, обновление страницы, результат и реванш на двух существующих аккаунтах. Сохраните оба каталога в /root.

## 4. Откат к 3.1.0

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root/hm311-release
echo '48394d7f67a4584afb3ad4d0faa51905b4167d93bdcdeb8d22cb6b394644bdb5  HM-3.1.1.tar.gz' | sha256sum -c -
cd HM-3.1.1
sha256sum --quiet -c MANIFEST
bash update311.sh rollback 915cc852f568f71ee6da5eab2fd2ff90b16b8299
echo 'rollback OK'
)
```

Перед откатом снова ограничьте вход и дождитесь завершения боёв. Копия хранится в /root/hm311-backup. После успешного восстановления метка ready меняется на restored. При ошибке базы или появлении активного боя откат может быть приостановлен. Не открывайте доступ до проверки состояния службы и файлов.
