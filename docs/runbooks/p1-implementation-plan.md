# P1: фінальний план впровадження (для погодження; код НЕ змінюється до окремого «так»)

Дата: 2026-12-06. База: `main` = `1d44b35`. Специфікація: `docs/design/p1-tower-activities-core-spec.md`; OpenSpec: `openspec/changes/add-tower-activities-core`; SQL: `docs/drafts/p1-tower-activities-core.*` (v2, 82/82 перевірок, 12/12 мутантів).
Загальні правила: тести спершу (червоні), кожен захист перевіряється мутацією; кожен етап — окрема гілка і окремий PR; **без автоматичного merge, без deploy, без живих Discord-мутацій, без production БД (O8)**; Tower Guard sync лишається вимкненим; міграція не застосовується до production без окремого погодження (O9); НЖ, B2/B3, F8/F11, нова зарплата, голосовий бот — поза P1.

## 1. Етапи (рекомендовані під-PR)

| Етап | Зміст | Залежності |
| --- | --- | --- |
| A. База | міграція з чернетки + `verify-schema` + pg-тести, портовані з проби | — |
| B. Сервіс і API | тип активності, рівні, `end`/`confirm-result`, умовне оновлення, `409` з тілом, `COMMANDER_REQUIRED`, `PLANNED_DUPLICATE` | A |
| C. Холдинги | резерв при старті захоплення, підвищення/звільнення при підтвердженні, ендпоінти менеджера, налаштування власності | A, B |
| D. Споживачі | досягнення, XP, календар, Discord-мітки і відповідь на конфлікт, guarded-імпорт, enum-и маршрутів | B |
| E. Frontend | типи, підписи, картка конфлікту з посиланням, поле `activityType` | B, D |

A–C можна злити в 2 PR (A+B, потім C); D і E — окремо. Між етапами — ваш огляд.

## 2. Точні файли

Бекенд (`dragon-house-backend/`):
- **Нові:** `migrations/0NN_tower_activities_core.sql` (NN — наступний вільний номер на момент етапу; **не** з чернетки 035 автоматично); `src/tower-defense/tower-holdings-repository.ts` (інтерфейс), `src/tower-defense/pg-tower-holdings-repository.ts`, `src/tower-defense/in-memory-tower-holdings-repository.ts`, `src/tower-defense/tower-holdings-service.ts`, `src/routes/family-tower-holdings.ts`; тести: `src/tower-defense/tower-activities-core.pg.test.ts`, `src/tower-defense/tower-holdings.pg.test.ts`, `src/tower-defense/tower-holdings-service.test.ts`, `src/routes/family-tower-holdings.test.ts`.
- **Змінюються:** `src/tower-defense/tower-defense-models.ts` (тип, статус, результати, DTO конфлікту), `tower-defense-errors.ts` (`TowerOpenActivityExists`, `ResultAlreadyConfirmed`, `CommanderRequired`, `HoldingLimitReached`, `InvalidTransition`), `tower-defense-repository.ts` + `pg-tower-defense-repository.ts` + in-memory реалізація (умовне оновлення, `end`, `confirm`, пошук живої активності, guarded-вставка), `tower-defense-service.ts` (`end`, `confirmResult`, `complete` як обгортка, старт з командиром і резервом), `src/routes/family-tower-defense.ts` (zod-enum, нові маршрути, `409` з тілом), `src/db/verify-schema.ts` (нові об'єкти), `src/db/tower-defense-schema.test.ts`, `src/e2e/seed-e2e-data.ts` (лише якщо seed створює кілька живих на вежу — перевірити).
- **Споживачі:** `src/achievements/achievement-service.ts` (фільтр `defense`), `src/member-activity/member-activity-service.ts`, `src/accounting/accounting-service.ts` (лише тест: `awaiting_result`/capture не рахуються), `src/achievements/reward-producer-service.ts` (тест O5), `src/calendar/family-calendar-service.ts` (мапінг `awaiting_result`), `src/discord/message-renderer.ts` (підпис), `src/discord/orchestration-service.ts` (відповідь на `409`, `complete` без змін), `src/discord/tower-guard-auto-sync-service.ts` / `upsertTowerGuardDefense` у PG-репозиторії (guarded insert), `src/app.ts` (реєстрація маршрутів).
- **Існуючі тести, які оновлюються:** `tower-defense-service.test.ts`, `pg-tower-defense-repository.test.ts`, `src/routes/family-tower-defense.test.ts`, `tower-guard-reconciliation.pg.test.ts`, `tower-h1-safe*.test.ts`, `tower-kd-*.test.ts`, `h1-known-defects.pg.test.ts` (очікування 23505 → guarded).

Frontend (`chrome_app/`): `entrypoints/dashboard/family/tower-defense-models.ts`, `tower-defense-service.ts`, `tower-defense-state.ts`, `dragon-tower-defense.tsx`, `dragon-event-models.ts`, `tower-defense-mock-data.ts`, `lib/family-tower-defense-backend-{client,mapper,operations,response}.ts`, `lib/family-tower-defense-read-adapter.ts`, `tests/dragon-tower-defense.test.ts`.

Документи: OpenSpec tasks, ROADMAP, PROJECT_STATUS, DECISIONS, `docs/verification/*` (результати).

## 3. Тести (спершу червоні)

1. **База (етап A):** усі 82 перевірки проби як `*.pg.test.ts` (рівні, індекс, тригери, резерв, відкладені інваріанти, відкат); мутаційна перевірка кожного захисту.
2. **Сервіс (B, C):** створення `draft/scheduled` без конфлікту; `409` для живих із тілом (id, статус, назва, командир, посилання); `COMMANDER_REQUIRED`; `PLANNED_DUPLICATE`; `end` без побічних ефектів; `confirm-result` ідемпотентний, 20 паралельних → один результат, один ефект; `complete` сумісний; `PATCH` не ставить `completed`; старт захоплення: резерв, відмова без вільного слота, 8 паралельних на 3 слоти → 3; `failed/cancelled` звільняє; `captured` підвищує; `lost` звільняє `held`; ручне введення: дубль, четверта, аудит; налаштування власності вимкнене за замовчуванням, при ввімкненому — відмови за правилом O7.
3. **Сумісність (D):** Discord `complete` (кнопка) без змін; імпорт Tower Guard поверх живої Hub-активності — 0 рядків, без помилки, решта знімка застосована; досягнення/XP/облік не рахують capture і `awaiting_result`; календар; Discord відповідь на `409` з посиланням.
4. **Frontend (E):** підписи, картка конфлікту, Playwright на справжньому backend (CI).
5. **Повний прогін:** backend у CI-режимі на PostgreSQL, `tsc`, lint, Playwright, GitHub Actions; репетиція відкату на одноразовій БД.

## 4. Ризики і пом'якшення

| Ризик | Пом'якшення |
| --- | --- |
| Production може мати кілька живих на вежу | міграція відмовляє атомарно; власник сам запускає preflight на копії; оператор закриває зайве |
| `409` ламає клієнт, що створює живу активність повторно | тіло з посиланням; UI і Discord обробляють; запис у release notes |
| Існуючі B1/H1/S1 тести припускають `23505`/кілька живих | оновити й повторно перевірити мутаціями |
| Резерв слота може відмовити старту захоплення | свідоме рішення O2; зрозуміле повідомлення |
| Дедлоки в advisory lock | один ключ, коротка транзакція, порядок: lock → вибір слота → оновлення активності → вставка холдингу |
| Тригери ускладнюють ручні правки БД | виправлення лише через сервіс; відкат задокументовано |
| Imported Tower Guard рядки без командира | тригер їх виключає (`external_source`) |

## 5. Що треба від власника перед етапом A

1. Погодити цей план і порядок під-PR.
2. Дозвіл перенести чернетку в `migrations/` (O9 тоді знімається лише для цього кроку).
3. Копія БД для preflight (не production), якщо потрібна перевірка на реальних даних — інакше застосування на production буде окремим рішенням із відмовою-за-замовчуванням.
4. Хто є «уповноваженим менеджером» для початкових холдингів (роль/права).

## 6. Наступний безпечний крок

Після merge цього docs-PR (вирішує власник): етап A на окремій гілці від свіжого `main` — міграція + pg-тести, без змін сервісу. Це найменший шматок, який можна перевірити повністю на одноразовій БД.
