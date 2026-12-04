# Safety Patch B1 — фінальний review, commit plan, PR description

Дата: 2026-12-05. Гілка `security/safety-patch-b1`, HEAD `191a441dbb995492c5bc480149f13598993e5d4f`. **Нічого не закомічено, не запушено, не staged, stash порожній.**

## Висновок

B1 **технічно готовий до PR** за обсягом, що можна перевірити локально, з двома застереженнями: (1) зміни GitHub CI перевірено лише симуляцією (реальний запуск Actions можливий тільки після відкриття PR); (2) у PR, окрім B1, потрапляють виправлення й захист середовища, тому PR запропоновано розбити (нижче).

## Докази (усі отримані в цій сесії)

| Перевірка | Результат |
|---|---|
| Backend typecheck / lint | exit 0 / exit 0 |
| Backend, режим CI, ізольована PG 16.16, `REQUIRE_POSTGRES_TESTS=true` | 62 файли, **463 passed, 0 skipped**; `assert-no-skipped-tests` OK |
| Backend без БД (локально) | 415 passed, 48 skipped (очікувано) |
| Concurrency (Discord claim) | 25 паралельних claim → 1 переможець; 40/40 запусків після виправлення D1 |
| Tower reconciliation на PG | 9 тестів, 10/10 запусків; 7 захистів перевірено мутаційно |
| Мутаційні перевірки нового коду | F1/F2 (3 мутації) + dual-key (1) + async-router (3) + tower (7): кожна ловиться |
| `db:verify` | 432/432 |
| Real-backend процес | 14/14 |
| **Playwright real-backend** | **21 passed, 0 failed, 0 flaky, 0 skipped** (3,7 хв), ізольована збірка + ізольована PG |
| Frontend | lint 0, tsc 0, тести 244 + 7 + 5 passed |
| CI-симуляція | позитив 0 skipped; без URL, недоступна БД, наявні skipped — явний провал |

## Що виправлено в GitHub CI

`.github/workflows/ci.yml`: додано `DRAGON_HOUSE_TEST_DATABASE_URL` (БД `dragon_house_test`) і `REQUIRE_POSTGRES_TESTS=true`; тест `src/test/postgres-required.test.ts` падає з явним повідомленням, якщо БД не задана чи недоступна; крок `scripts/assert-no-skipped-tests.mjs` падає за будь-якого skipped/todo або нуля тестів (vitest JSON-звіт, `vitest-report.json` в `.gitignore`). **Не перевірено:** реальний запуск Actions.

## Як захищено E2E reset

Рівні захисту (reset заборонений при будь-якому порушенні):
1. Playwright `global-setup`: більше не читає жодного `.env`; вимагає явний `E2E_DATABASE_URL`, loopback, ім'я `dragon_house_e2e`; дочірні процеси отримують очищене оточення (без `DISCORD_*`, `PG*`, успадкованого `DATABASE_URL`) і вимкнений dotenv.
2. Backend `e2e-db-guard`: явний URL = `DATABASE_URL`; фактична адреса, порт, `data_directory` (і `E2E_EXPECTED_DATA_DIR`) із самого сервера; позначка «одноразова БД» (коментар `dragon-house-disposable-e2e`); на сервері немає не-тестових баз.
3. `loadConfig` у `NODE_ENV=test` відмовляє від не-loopback та від імені БД без `test`/`e2e`.
Доведено вживу: дозволено на моєму кластері, відмовлено без явного URL, відмовлено коли на сервері є база `dragon_house`.

## F1 / F2

Виконана дія не позначається `failed` (повтори запису, ізоляція збою проєкції, інакше `received` + `DISCORD_ACTION_OUTCOME_UNKNOWN`). `received` старше 300 с виявляється, позначається й **ніколи не повторюється автоматично**. Ручний розбір: `npm run discord:actions:review -- list` та `resolve <key> --as succeeded|failed --by <id> --note "<чому>" --confirm` (за замовчуванням dry run, нічого не виконує). **Без нової міграції** (використано `status`, `error_code`, `metadata`). Обмеження: `updated_at` рядка `received` не змінюється при позначці, тож вік рахується від claim.

## F8

Нешкідливо для 5 наявних міграцій (009, 011, 020, 021, 022). Реальна вада для майбутніх файлів: якщо файл із власним `COMMIT` падає після нього, лишається частина схеми без запису в `schema_migrations`. Застосовані міграції не чіпались. Окремий proposal: `openspec/changes/harden-migration-runner-transactions`.

## Усі змінені файли

**Змінені (43):** `.github/workflows/ci.yml`; `chrome_app/package.json`, `playwright.real-backend.config.ts`, `tests/e2e/global-setup-real-backend.ts`; backend: `.gitignore`, `package.json`, `src/app.ts`, `src/server.ts`, `src/config/env.ts`, `src/config/env.test.ts`, `src/e2e/e2e-db-guard.ts`, `src/discord/{auto-sync-service,discord-service,discord-service.test,orchestration-repository,orchestration-service,orchestration-service.test,tower-guard-auto-sync-service}.ts`, `src/tower-defense/{pg-tower-defense-repository,pg-tower-defense-repository.test,tower-defense-repository,tower-defense-service.test}.ts`, плюс **21 route-файл** (механічна заміна `Router()` на `createAsyncRouter()`).

**Нові код/тести:** `chrome_app/tests/e2e-safety.test.ts`, `tests/e2e/e2e-safety.ts`, `wxt.e2e.config.ts`; backend: `scripts/assert-no-skipped-tests.mjs`, `src/http/{async-router,async-router.test}.ts`, `src/discord/{orchestration-concurrency.pg.test,orchestration-repository.test,review-actions,review-actions.test}.ts`, `src/e2e/{e2e-db-guard.test,e2e-db-guard.pg.test}.ts`, `src/test/postgres-required.test.ts`, `src/tower-defense/tower-guard-reconciliation.pg.test.ts`.

**Нові не-код:** `AGENTS.md`; `docs/*` (PROJECT_STATUS, VISION, ARCHITECTURE, MODULE_MATRIX, ROADMAP, DECISIONS, RESEARCH, `audits/`, `research/`, `verification/`); `openspec/` (config + 4 changes); `.agents/`, `.claude/`, `skills/` (генерується OpenSpec, 28 файлів).

**Не змінено:** `chrome_app/lib`, `chrome_app/entrypoints` (Quant, Ember Gate), бекенд Accounting/Treasury (окрім механічного swap роутера), жодна застосована міграція.

## Фактичні локальні коміти (2026-12-05, `security/safety-patch-b1`, база `191a441`)

Один PR із п'ятьма логічними комітами. Кожен коміт перевірено **на стейджнутому вмісті окремо** (експорт індексу в тимчасову теку, свіжа ізольована PostgreSQL 16.16, послідовний CI-режим), до створення коміту.

| # | SHA | Коміт | Файли | Перевірка стейджнутого вмісту |
|---|---|---|---|---|
| 1 | `4935f79` | fix(discord,tower,http): B1 reliability | 39 | typecheck 0, lint 0, 58 файлів / 426 тестів |
| 2 | `ed9455c` | feat(discord): unresolved actions, F1/F2 | 6 | 59 / 437 |
| 3 | `f67e349` | security(e2e): ізоляція E2E reset | 16 | backend 61 / 462; frontend lint 0, tsc 0, 256 тестів |
| 4 | `ce48814` | ci: обов'язкові PG-тести + сумісність E2E-job | 6 | 62 / 465, 0 skipped, assert OK |
| 5 | `8179f52` | docs: OpenSpec, документація, питання власнику | 74 | `openspec validate` ×4, скан секретів 0 |

Узгодження груп з пропозицією власника:
- Файли `orchestration-repository.ts`, `orchestration-service.ts` та `orchestration-concurrency.pg.test.ts` містять і B1, і F1/F2. Щоб коміт 1 проходив без F1/F2, для нього зібрано «B1-only» варіанти (відкочено лише відомі F1/F2-блоки), а коміт 2 додає повні версії.
- Коміти 3 і 4 **зв'язані**: у `ci.yml` вже була job `real_backend_e2e`, яку новий guard ламав би (немає явного URL, немає позначки БД, контейнер GitHub віддає приватну адресу). Виправлення сумісності (і невелика правка guard-а для `GITHUB_ACTIONS`) лежить у коміті 4, бо історію я не переписую. Тому 3 і 4 мають іти в одному PR; сам коміт 3 без коміту 4 зламав би цю CI-job.
- Коміт 5 містить і документи, і згенеровані OpenSpec-скіли (`.agents`, `.claude`, `skills`).

## Commit plan (початкова пропозиція; замінена розділом вище)

Різні PR зменшують ризик і спрощують ревʼю. Усі у feature-гілки від `main`; B1-гілка — база.

1. **`security/safety-patch-b1`** — `fix(http): forward async errors, fail closed on fatal` (`async-router*`, `app.ts`, `server.ts`, 21 route-файл); `fix(discord): atomic idempotent action claim and safe interactions` (`discord-service*`, `orchestration-repository*`, `orchestration-service*`, `auto-sync-service.ts`); `fix(tower): protect terminal states, Hub edits and ordering in Discord sync` (`tower-defense/*`, `tower-guard-auto-sync-service.ts`); `test(pg): concurrency and reconciliation proofs` (`*.pg.test.ts`).
2. **`feat/discord-unresolved-actions`** (після п.1) — F1/F2: зміни `orchestration-service.ts`/`repository`, `review-actions*`, `package.json` скрипт.
3. **`security/e2e-isolation`** — F4/F5: `e2e-db-guard*`, `env.ts` guard, `chrome_app` safety, `wxt.e2e.config.ts`, Playwright config, `docs/verification/`.
4. **`ci/require-postgres-tests`** — CI + `postgres-required.test.ts` + `assert-no-skipped-tests.mjs` + `.gitignore`; після злиття — перевірити реальний Actions.
5. **`docs/project-control`** — `AGENTS.md`, `docs/`, `openspec/`, `.agents/.claude/skills`.

Примітка: файли `orchestration-repository.ts` і `orchestration-service.ts` мають зміни і з п.1 (claim), і з п.2 (F1/F2); їх зручніше комітити одним патчем у п.1, якщо власник не вимагає окремого PR для F1/F2.

## PR description (чернетка, для п.1)

**Safety Patch B1: идемпотентні Discord-дії, безпечна синхронізація вишок, стійкі помилки HTTP**

*Що змінено.* Атомарне присвоєння Discord-дії (унікальні ключі `idempotency_key` і `interaction_id`, `ON CONFLICT DO NOTHING`); дедуплікація interaction id, безпечні відповіді на interaction; стан gateway; async-помилки Express 4 → єдиний обробник із санітизованою відповіддю; fatal-помилка завершує процес з кодом 1; Tower Guard sync не чіпає `completed`/`cancelled`, старіші дані, правки Hub та Hub-КД, закриває stale лише консервативно, серіалізований advisory lock.

*Чому.* Подвійне виконання дій і перезапис ручних/термінальних даних Discord-синхронізацією.

*Як перевірено.* PostgreSQL 16.16 (ізольований кластер), 463 тести / 0 skipped; 25 паралельних claim; мутаційна перевірка кожного захисту; real-backend процес 14/14; Playwright real-backend 21/21; frontend 251/251.

*Знайдено й виправлено в ході перевірки.* `claimAction` кидав 23505 при гонці по `interaction_id` (7 із 20 запусків до виправлення).

*Ризики/зауваження.* Відповідь на необроблену помилку маршруту тепер `{"error":"internal_error"}`; Quant, Ember Gate, міграції не змінено; зміна CI — окремим PR.

## Що не доведено

Реальний GitHub Actions; поведінка з живим Discord (свідомо не чіпався); порівняння часових міток зі змішаними зсувами (усі джерела дають UTC `toISOString()`); тести Quant RP Helper відсутні (F9).

## Залишкові ризики

1. F3 у CI вирішено лише в коді — потрібен реальний прогін. 2. Реальні `.env` досі містить dev-секрети; захист — guard-и, а не видалення. 3. Правила вишок [I] не підтверджені власником (14 питань). 4. F8 не виправлено. 5. `db:reset:dev` має власний захист (лише `NODE_ENV=development` і `CONFIRM_DATABASE_RESET=dragon_house`), але він навмисно працює з dev-БД і не перевіряє ідентичність сервера; для цього скрипта додатковий guard не додавався.
