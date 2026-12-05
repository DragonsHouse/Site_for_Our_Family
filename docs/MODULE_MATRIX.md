# Dragon House — матриця модулів

Станом на 2026-12-05. Дані: структура файлів і результати запусків у сесії аудиту. Стани **різні**:
- **Код** — файли існують (кількість backend src / tests у модулі).
- **Тести** — автотести проходять (backend 423/423 на PostgreSQL; frontend 251/251).
- **Поведінка** — перевірена реальним запуском у цьому аудиті. Якщо «—», реальна поведінка **не перевірялась**.
- **Готово** — лише власник може визнати модуль готовим до використання; тут не заявляється.

| Модуль | Код (src/tests) | Frontend | Тести | Поведінка перевірена | Залежності | Проблеми / ризики | Пріоритет |
|---|---|---|---|---|---|---|---|
| Auth, сесії | auth 11/3, routes/auth | family-backend-auth-client | так | синтетичний E2E-логін на ізольованій БД | members, discord | passwordless-логін вилучено (Safety A); B2: безпечні запрошення | B2 |
| Members, ієрархія | members 6/1, member-activity 3/1 | member-api/directory/activity clients | так | — | auth | ролі `owner/deputy/moderator/member`, ранг 1–10 захардкоджені в CHECK; B2: захист owner | B2 |
| Discord orchestration | discord 27/14 | family-discord-orchestration-client | так | **атомарний claim, retry, concurrency (PG)** | quests, tower, events | D1 виправлено; F1, F2 | B1 |
| Discord OAuth / link / roles | у складі discord | family-discord-sync-client | так (4 PG-набори) | — | auth, members | нікнейм ≠ доказ власності (B2) | B2 |
| Quests | quests 5/2 | family-quest-* clients | так | — | accounting, discord | payout-логіка в accounting | B3/далі |
| Tower Defense | tower-defense 5/2 | family-tower-defense-client | так | **reconciliation на PG: terminal, Hub-вибори, lock** | discord, calendar | F6, F7 | B1 |
| Calendar / Events | calendar 1/1, family-events 5/1 | family-events-backend-client | так | читання `/family/calendar` на живому backend | events, tower, quests | — | середній |
| Accounting + Treasury | accounting 8/3, treasury 5/1 | accounting/treasury/reward-allocations clients | так | — | quests, members | B3: незмінність пакетів виплат, розділення повноважень; найбільший файл `accounting-service.ts` | B3 (критичний) |
| Achievements | achievements 10/2 | achievements client | так | — | members, events | — | низький |
| Map | family-map 5/1 | map client + panel | так | — | assets | — | низький |
| Content (новини, правила) | content 5/1 | content client | так | — | auth | — | низький |
| Assets (файли) | assets 6/3 | shared-assets client | так | — | auth | зберігання на файловій системі | середній |
| Audit log | audit 1/1, routes/audit | — | так | — | усі | захист приватних полів (Safety A) | середній |
| HTTP-шар / помилки | http 3/2 | — | так | **500 → internal_error, fatal exit** | — | B1 | B1 |
| БД, міграції | db 6/3, 35 SQL | — | так | міграції на PG 16.16 застосовано, verify 432/432 | — | F8: попередження про вкладені транзакції | середній |
| **Quant RP Helper** | — (лише frontend) | `buyers-panel`, `buyer-ingest`, `buyer-socket-transport`, `quantfun-*-parser`, `db.ts` (IndexedDB) | **немає окремих тестів** (F9) | — | — | зберегти повністю; винос — окремий етап | пізніше |
| Ember Gate / Dragon UI | — | `dragon-*` + `dragon-ember-gate.test.ts` | так | — | — | не переписувати; затверджений дизайн | — |
| **Мультипроєктність** | — | — | — | — | schema | **у схемі немає поняття ігрового проєкту** (0 збігів `project_id/server_id` у міграціях) | архітектурне рішення потрібне |
| **DEMO-режим** | — | — | — | — | усе | у відстежуваних файлах згадок немає | пізніше |
| CI | `.github/workflows/ci.yml` | — | — | — | — | **F3: PG-тести в CI пропускаються**; Node 22 vs 24 | високий |

## Стани, які мають бути розрізнені

Для більшості рядків відомо лише «код існує, тести проходять». Реальна поведінка перевірена тільки в областях, позначених жирним. Решта потребує окремих E2E-перевірок у відповідному OpenSpec change.
