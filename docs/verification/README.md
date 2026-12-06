# Ізольована перевірка backend і E2E на PostgreSQL

Мета: запускати PG-інтеграційні тести та real-backend E2E **не торкаючись dev/production БД, реального `.env` і Discord**.

## Принципи

1. Окремий кластер PostgreSQL на `127.0.0.1` і нестандартному порту, окрема база `dragon_house_e2e`, позначена «одноразовою».
2. Node запускається лише через launcher `run-safe.ps1`, який:
   - видаляє з оточення `DISCORD_*`, `DATABASE_URL`, `PG*`, `E2E_*`;
   - виставляє `DOTENV_CONFIG_PATH` на безпечний файл поза репозиторієм (справжній `.env` не читається);
   - виставляє `DRAGON_HOUSE_TEST_DATABASE_URL` та **явний** `E2E_DATABASE_URL` лише з безпечного файлу;
   - відмовляється працювати, якщо URL не `127.0.0.1:<порт ізольованого кластера>/dragon_house_e2e`.
3. Деструктивні E2E-команди (`e2e:db:reset`, `e2e:db:setup`, `e2e:db:seed`) **самі** перевіряють безпеку й відмовляють при будь-якому порушенні (`src/e2e/e2e-db-guard.ts`):
   - `E2E_DATABASE_URL` передано явно і збігається з `DATABASE_URL` (ніколи не береться з `.env`);
   - хост loopback, ім'я БД = `E2E_DATABASE_NAME` і містить `e2e`;
   - фактична адреса сервера loopback, фактичний порт збігається з URL (`inet_server_addr()`, `inet_server_port()`);
   - `data_directory` читається (і збігається з `E2E_EXPECTED_DATA_DIR`, якщо заданий);
   - БД має коментар `dragon-house-disposable-e2e` (виставляється свідомо при створенні кластера);
   - на сервері немає інших БД, окрім `postgres` та тих, чиї імена містять `e2e`/`test`.
4. У `NODE_ENV=test` `loadConfig` відмовляється від не-loopback `DATABASE_URL` і від імені БД без `test`/`e2e` (захист від dev `.env`).
5. Зупиняти лише власний postmaster (`pg_ctl stop -m fast`).

## Створення кластера (Windows, PowerShell)

1. Завантажити PostgreSQL 16 Windows x64 ZIP зі сторінки EDB (посилання з підписом **Windows x86-64**, не Mac OS X!) і звірити SHA-256 з файлом `.sha256` поруч. Перевірити підпис exe (`Get-AuthenticodeSignature`).
2. Розпакувати лише `pgsql/bin`, `pgsql/lib`, `pgsql/share` (`tar -xf ... pgsql/bin pgsql/lib pgsql/share`).
3. `initdb -D <data> -U dh_e2e_user --pwfile=<файл> --auth-host=scram-sha-256 --auth-local=scram-sha-256 -E UTF8 --locale=C`; у `postgresql.conf`: `listen_addresses='127.0.0.1'`, `port=57183`; у `pg_hba.conf` лише `host all all 127.0.0.1/32 scram-sha-256`.
4. Запустити через `pg_ctl` (не `postgres.exe`: elevated-токен заборонений). Для довгих сесій — через `Invoke-CimMethod Win32_Process Create`, інакше процес помирає разом із сесією harness-а.
5. `createdb dragon_house_e2e`, потім **позначити**: `COMMENT ON DATABASE dragon_house_e2e IS 'dragon-house-disposable-e2e';`
6. `safe.env` (поза репозиторієм): `NODE_ENV=test`, `E2E_TEST_MODE=true`, `E2E_DATABASE_NAME=dragon_house_e2e`, `DATABASE_URL`, `E2E_DATABASE_URL` (те саме), `E2E_EXPECTED_DATA_DIR`, `PORT`, `DISCORD_*_ENABLED=false`.

## Запуск

- Тести backend: `npx vitest run --color=false` через launcher (`run-safe.ps1 -WorkDir <backend> npx vitest run`). Не передавайте `--` через launcher (PowerShell трактує як параметр).
- Режим CI локально: `REQUIRE_POSTGRES_TESTS=true`, потім `node scripts/assert-no-skipped-tests.mjs vitest-report.json`.
- Real-backend Playwright: збірка розширення в **окрему теку** (не `.output`):
  `WXT_E2E_OUT_DIR=<abs dir> VITE_DRAGON_HOUSE_BACKEND_API_BASE_URL=http://127.0.0.1:58246 npm run build:chrome:e2e` (у `chrome_app`),
  потім `run-real-e2e.ps1` (піднімає backend відв'язано, запускає Playwright з `PLAYWRIGHT_EXTENSION_DIR`, не перезаписує звіти користувача, зупиняє лише свій backend).
- `global-setup` Playwright вимагає явний `E2E_DATABASE_URL` і більше не читає backend `.env`; для вже підготовленої БД: `PLAYWRIGHT_SKIP_E2E_DB_SETUP=true`.

## Файли

- `run-safe.ps1` — launcher; `run-real-e2e.ps1` — Playwright real-backend; `e2e-b1.mjs` — харнес реального процесу backend (health, примусова async-помилка, fatal exit); `f8-probe.mjs` — експеримент F8 для міграційного раннера; `shutdown-m2.mjs` — перевірка реального процесу backend для M2/M2b (SIGTERM і фатальна помилка, у тому числі із завислим клієнтом пулу; запускати лише через `run-safe.ps1`, порт 58247, Discord вимкнено; SIGTERM на Windows емулюється подією в процесі).

Шляхи всередині скриптів вказують на `%TEMP%\dh-pg16-e2e`; змініть `$root`, якщо кластер деінде.

## Заборонено

- Запускати `chrome_app` `test:e2e:real` без `E2E_DATABASE_URL` (тепер код відмовить сам).
- Використовувати `npm run db:reset:dev` / `e2e:db:reset` на сервері, де є не-тестові бази.
- Перезаписувати `chrome_app/.output` для E2E.

- `h1-035-draft-probe.mjs` — перевірка **чернетки** міграції 035 (`docs/drafts/h1-035-episodes.draft.sql`) і її відкату на тимчасовій БД ізольованого кластера (створює й видаляє власну БД; лише через `run-safe.ps1`; у `migrations/` нічого не змінює).

- `p1-core-draft-probe.mjs` — перевірка **чернетки** міграції P1 (`docs/drafts/p1-tower-activities-core.*.sql`) на двох тимчасових БД: сумісність зі старими даними, негативні перевірки, паралельні з'єднання, відкат, відмова на дублікатах (52 перевірки). Лише через `run-safe.ps1`; змінна `P1_DRAFT_FILE` дозволяє підставити змінену чернетку для мутаційної перевірки; у `migrations/` нічого не змінює.
