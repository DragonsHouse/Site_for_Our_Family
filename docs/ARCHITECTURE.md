# Архітектура (перевірений стан)

Станом на 2026-12-05. Описано те, що підтверджено читанням коду й запусками.

## Склад репозиторію

- `dragon-house-backend/` — Node.js + TypeScript + Express 4, PostgreSQL (`pg`), `discord.js`, `zod`, `vitest`. 35 SQL-міграцій у `migrations/`.
- `chrome_app/` — браузерне розширення на WXT + React (entrypoints: dashboard, popup, options, background, content). Містить Hub-клієнти (`lib/family-*-backend-client.ts`) і Quant RP Helper (`buyers-panel`, `buyer-*`, `quantfun-*`, IndexedDB `db.ts`).
- `.github/workflows/ci.yml` — два jobs: Backend (postgres:16, typecheck, lint, test, build, migrate, verify) і Chrome Hub.

## Backend: шари

`routes/` (21 router, `createAsyncRouter`) → сервіси домену (`auth`, `members`, `quests`, `tower-defense`, `accounting`, `treasury`, `achievements`, `calendar`, `family-events`, `family-map`, `content`, `assets`, `discord`) → репозиторії (`Pg*Repository` та `InMemory*/Memory*` для тестів) → PostgreSQL.

- Конфіг: `src/config/env.ts` (zod; `NODE_ENV` обов'язковий; **автозавантаження `.env` через `dotenv/config`**).
- Помилки: `src/http/async-router.ts` — обгортка Express 4, яка передає rejected-проміси в єдиний обробник (`{"error":"internal_error"|"request_failed"}`); `server.ts` робить graceful shutdown і `exit 1` при fatal.
- Discord: `DiscordService` (gateway, кнопки/команди, дедуплікація interaction id) → `DiscordOrchestrationService` (атомарний claim за idempotency key → виклик доменного сервісу → проєкція в повідомлення).
- E2E-захист БД: `NODE_ENV=test`, `E2E_TEST_MODE=true`, ім'я БД містить `e2e` і збігається з `E2E_DATABASE_NAME`.

## Дані

- Ролі: `owner | deputy | moderator | member`; ранг 1..10 (CHECK у `001_family_auth.sql`).
- Ключові механізми конкурентності: унікальні індекси `idempotency_key` та `interaction_id` у `discord_orchestration_actions`; `pg_advisory_xact_lock` для Tower Guard reconciliation; умови `updated_at <= synced_at` для захисту Hub-правок.
- **Поняття ігрового проєкту в схемі відсутнє** — мультипроєктність потребує міграційної стратегії (див. `DECISIONS.md`, `ROADMAP.md`).

## Межа довіри

Discord → Backend: лише через сервіси домену й права користувача; нікнейм не ідентифікує. Hub ↔ Backend: bearer-сесії; синтетичний E2E-логін `/api/e2e/auth/login` доступний лише в E2E-середовищі з loopback.

## Відомі архітектурні ризики

F3 (PG-тести не в CI), F4/F5 (автозавантаження `.env`, global-setup E2E), F8 (міграційний раннер), відсутність мультипроєктності, відсутність тестів Quant. Деталі: `docs/audits/B1-verification-report.md`.

## Цільова архітектура керування вишками (проєкт, 2026-12-06)

Затверджений напрям: Family Hub і наш Dragon House Bot — два рівноправні інтерфейси однієї системи; PostgreSQL і backend — єдине джерело істини; Discord — проєкція через чергу з повторами й відновленням; сторонній Tower Guard необов'язковий. Нічого з цього ще не реалізовано (поточний код див. вище). Деталі, діаграми, модель участі й ідентичності, міграції, план PR: `docs/design/quant-unified-hub-discord-management.md`; OpenSpec: `redesign-quant-tower-system` (D13-D17).
