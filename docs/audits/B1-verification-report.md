# Safety Patch B1 — звіт перевірки

Дата: 2026-12-04/05. Гілка `security/safety-patch-b1`, HEAD `191a441dbb995492c5bc480149f13598993e5d4f`. OpenSpec change: `verify-safety-patch-b1` (24/25).
Статус: **не закомічено, не запушено** (NO COMMIT / NO PUSH / NO MERGE / NO DEPLOY до рішення власника).

## Висновок

B1 за перевіреним обсягом працює як задумано **після одного виправлення** (D1 нижче). Не перевірено: Playwright real-backend E2E (задача 4.5) і реальна поведінка з живим Discord (за дизайном не чіпалось). Рекомендація: дозволити фінальне рев'ю та коміт після рішень по F3 і 4.5.

## Середовище перевірки

- PostgreSQL 16.16 Windows x64 від EnterpriseDB. ZIP 378 063 326 байт, SHA-256 `AEF2668E9CAF7CB7106335B57B098CB400AFE9796912A28F9404DE0F5D075AC1` збігся з опублікованим EDB. Підпис exe: Valid, EnterpriseDB Corporation.
- Ізольований кластер: тека у `%TEMP%\dh-pg16-e2e`, користувач `dh_e2e_user`, `scram-sha-256`, лише `127.0.0.1:57183`, база `dragon_house_e2e`. Без Windows Service, без змін PATH.
- Перед reset перевірено: `current_database()`, адреса, порт, `data_directory`, PID слухача = postmaster цього data dir.
- Node запускався через launcher із `DOTENV_CONFIG_PATH` на безпечний файл поза репозиторієм; підтверджено: довжина `DISCORD_BOT_TOKEN`=0, `DISCORD_CLIENT_SECRET`=0.
- Після перевірок зупинено лише мій postmaster (PID 29244): процесів 6 → 0, порти закриті.

## Докази

| Перевірка | Результат |
|---|---|
| typecheck / lint | exit 0 / exit 0 |
| vitest без БД | 385 passed, 17 skipped |
| vitest з PostgreSQL (до нових тестів) | 402 passed, 0 skipped |
| vitest фінально, 3 запуски поспіль | 58 файлів, 423 passed, 0 failed |
| `db:migrate` / `db:verify` / status | усі міграції (до `034`), 432 перевірки ok, 0 failed, pending=[] |
| Нові PG-тести claim | 7 тестів; 40/40 запусків після виправлення (до: 13/20) |
| Нові PG-тести Tower reconciliation | 9 тестів; 10/10 запусків |
| Нові тести async-router | 5 тестів (усього 10) |
| Мутаційна перевірка | 10 мутацій захистів B1 (lock, terminal, Hub-cooldown, Hub-edit ×2, порядок часу, newer-signal, double-wrap, arity-4, масиви) — кожна ловиться тестом; вихідні файли відновлено, хеші збіглись |
| Real-backend процес E2E | 14/14 (health, 500 → `{"error":"internal_error"}` за 52 мс, відновлення, fatal exit code 1 + один лог-запис) |
| Frontend (`chrome_app`) | 251 passed (244 + 7), 0 failed; `chrome_app` без змін у git |

## Дефект B1, знайдений і виправлений

**D1 — `claimAction` кидав 23505 під гонкою.** `ON CONFLICT (idempotency_key) DO NOTHING` не покриває другий унікальний індекс `idx_discord_orchestration_actions_interaction` (за замовчуванням `idempotencyKey = interactionId`). Переможений отримував виняток поза `try` в `handleInteraction` замість `false`. Дія двічі не виконувалась, але поведінка суперечила специфікації. Виправлення: `ON CONFLICT DO NOTHING` (`orchestration-repository.ts`), узгоджено unit-тест. Раніше 7/20 запусків падали, після — 40/40.

## Знахідки, які не змінював (рішення власника або окремі завдання)

| ID | Серйозність | Опис | Пропозиція |
|---|---|---|---|
| F1 | середня | Осиротілий `received`: якщо процес помер між claim і записом результату, повторна доставка завжди дає `DISCORD_ACTION_IN_PROGRESS`. Дія виконується щонайбільше раз (безпечно), але статус хибний. | Фоновий «жнивар»: `received` старше N хв → `failed/unknown`; тест вже документує поточну поведінку. |
| F2 | низька-середня | Якщо `saveAction('succeeded')` падає **після** виконаної дії, `catch` позначає дію `failed` (виявлено через FK у тесті). Користувач бачить помилку, хоча дію виконано. | Розділити фазу виконання й фазу запису результату; логувати розбіжність. |
| F3 | **висока** | CI піднімає `postgres:16`, але не виставляє `DRAGON_HOUSE_TEST_DATABASE_URL`: усі PG-інтеграційні тести (17 існуючих + 16 нових) у CI **мовчки пропускаються**. | Додати змінну в backend job CI (окреме завдання, разом із branch protection). |
| F4 | висока (безпека) | `src/config/env.ts` робить `import 'dotenv/config'`; реальний `.env` з `DATABASE_URL` та токеном Discord підтягується в будь-який запуск тестів/скриптів. | Для тестів задавати `DOTENV_CONFIG_PATH`; розглянути окремий `.env.test` і guard у `loadConfig`. |
| F5 | висока (безпека) | `chrome_app/tests/e2e/global-setup-real-backend.ts` без `E2E_DATABASE_URL` бере `DATABASE_URL` з реального `.env` і виконує `e2e:db:reset` на тому ж сервері (guard перевіряє лише ім'я БД). | Вимагати явний `E2E_DATABASE_URL`, відмовляти якщо хост не loopback або порт збігається з dev. |
| F6 | низька | Порівняння `lastDiscordMessageAt` у SQL текстове. Коректне, бо всі джерела дають `toISOString()` (UTC, фіксована ширина); змішані зсуви не тестувались. | Привести до `::timestamptz` як захист на майбутнє. |
| F7 | інформаційна | Defense, відредагований у Hub після синхронізації, назавжди «заморожений» для Discord-синхронізації (fail-safe: не закриваємо помилково). | Показати це в Tower Defense UX/рев'ю. |
| F8 | середня | Міграційний раннер: у логу PostgreSQL під час міграцій `there is already a transaction in progress` / `no transaction in progress`. Ймовірно, SQL-файли містять власні BEGIN/COMMIT всередині транзакції раннера. Атомарність міграцій не гарантована. Не пов'язано з B1; причину не досліджував. | Окреме завдання: дослідити `src/db/migrations.ts`. |
| F9 | середня | У `chrome_app` немає окремих тестів Quant RP Helper (лише згадка в `extension-shell-contract.test.ts`). | Додати характеризаційні тести перед виносом Quant у окремий репозиторій. |
| F10 | низька | CI на Node 22, локально Node 24. | Вирівняти або додати матрицю. |
| F11 | середня | Checksum міграцій залежить від закінчень рядків: закомічені blob-и міграцій мають CRLF, а робоче дерево на цій машині LF (`core.autocrlf=true`). БД, змігрована з одного варіанту, дає `checksum mismatch` для іншого (виявлено при перевірці коміту з `git archive`). | Нормалізувати закінчення рядків перед хешуванням (частина `harden-migration-runner-transactions`) або додати `.gitattributes`. |
| F12 | низька-середня | PG-набори самі застосовують міграції у `beforeAll`; на **свіжій** БД паралельні файли гоняться (`duplicate key … pg_extension_name_index`, `relation … does not exist`). CI обходить це через `--poolOptions.forks.singleFork`; локальний паралельний запуск на чистій БД падає. | Один глобальний крок міграції перед тестами (vitest globalSetup) замість міграції в кожному наборі. |
| F13 | висока (виправлено) | У CI вже є job `real_backend_e2e`, що напряму викликає `e2e:db:reset/setup`. Новий guard її ламав би: немає явного `E2E_DATABASE_URL`, немає позначки «одноразова БД», а контейнер PostgreSQL у GitHub повідомляє приватну адресу (`172.x`), не loopback. | Виправлено в коміті CI: явний URL, крок позначення БД, приватна адреса приймається лише при `GITHUB_ACTIONS=true`. **Не перевірено** на справжньому Actions (psql на runner, адреса контейнера). |

## Що змінено у робочому дереві порівняно з початком сесії

- `dragon-house-backend/src/discord/orchestration-repository.ts` — D1 (один рядок).
- `dragon-house-backend/src/discord/orchestration-repository.test.ts` — оновлено очікування SQL.
- `dragon-house-backend/src/http/async-router.test.ts` — +5 тестів.
- Нові: `src/discord/orchestration-concurrency.pg.test.ts`, `src/tower-defense/tower-guard-reconciliation.pg.test.ts`.
- Нові (не код B1): `openspec/`, `.claude/`, `.agents/`, `skills/`, `docs/`.
- Нічого не скинуто, не закомічено, не запушено.

## Як повторити перевірку

Див. `docs/verification/README.md`. Тека `%TEMP%\dh-pg16-e2e` (бінарники, launcher, зупинений data dir) збережена до рішення власника; видалення потребує погодження.

## Проблеми процесу (для майбутніх запусків)

- `postgres.exe` не стартує з elevated-токена, потрібен `pg_ctl`.
- Процес, запущений із виклику harness-а, помирає разом із сесією; для довгих сесій запускати `pg_ctl` через WMI (`Win32_Process.Create`).
- `RandomNumberGenerator.Fill` недоступний у Windows PowerShell 5.1; використовувати `GetBytes`.
- `npm test -- --color=false` через launcher ламається (PowerShell трактує `--`); використовувати `npx vitest run --color=false`.
