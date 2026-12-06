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


## Оновлення 2026-12-05 (за фінальним review PR #2 і новим баченням)

| Модуль | Зміна оцінки |
|---|---|
| Tower Defense (синхронізація) | **H1:** після першої завершеної чи скасованої оборони вежа «глухне» (один рядок на вежу, `tower:N`); **M1:** КД з Hub не переоцінюється, нагадування для нього не надходять. Причини підтверджені кодом, не запуском. Дизайн виправлення: `fix-tower-episodes-and-kd`. |
| Tower Defense (нова система Quant) | Затверджене бачення збережено в `redesign-quant-tower-system` (активності capture/defense, 3 слоти, КД 5 год, ремонт вручну, зарплата за підтверджену участь). Нічого не реалізовано. |
| Мультипроєктність Quant + NJ | Напрям підтверджено (одне ядро, один Discord-сервер, два проєкти). ERD і план: `docs/design/multi-project-quant-nj.md`. Схеми немає. |
| Процес backend (shutdown) | **M2:** fatal-завершення може зависнути на `pgPool.end()`. План `harden-runtime-shutdown-and-discord-health`. |
| Discord health | **M3:** після `ShardResume` health показує «не підключено». Подія є в discord.js 14.27.0. Той самий change. |
| Тестове середовище PostgreSQL | **F12:** паралельні набори гонкуються на свіжій БД; CI обходить `singleFork`. План `stabilize-postgres-test-setup`. |
| Мапа | точки зберігаються у спільному JSON, `id` нестабільний (клієнтський, за замовчуванням індекс): для посилань потрібен стабільний `uid`. |

## Оновлення 2026-12-06 (єдине керування вишками Hub + Discord)

| Модуль | Стан і рішення |
|---|---|
| Участь в активностях | Унікальність `(defense_id, family_member_id)` **вже є** (014). Додаються `ready_at`, `version`, `last_source`; єдиний запис для Hub і Discord (P2). |
| Discord-проєкції | Реєстр повідомлень, `payload_hash`, атомарний claim **є**; немає черги з повторами, табло, постійних карток, лог-каналу, відновлення видаленої картки (P8). Проєкція зараз викликається з одного Hub-маршруту. |
| Створення активностей з Discord | Немає. Потрібне в P3 (кнопки, select, modal). |
| Володіння (≤3 вишки) | Немає (P5). |
| Захисний КД, намір ремонту, основний/запасний ремонтник | Статус за часом є (S1); періоди, намір і призначення — немає (P6). |
| Записи КД і конфлікти 2/10 хв | Немає (036, P7). |
| Відкрита активність на вишку | **Обмеження в БД відсутнє:** перевірено, три відкриті Hub-оборони однієї вишки приймаються (P1). |
| Tower Guard | Необов'язковий адаптер спостережень (P12); sync вимкнений. Чернетка міграції 035 у `docs/drafts/` для адаптера. |
| Нарахування | Множники затверджені; база не визначена; ставки неактивні (P10). Discord не платить. |
| Карта | Нестабільні id точок; потрібні `uid` і знімки (P9). |
