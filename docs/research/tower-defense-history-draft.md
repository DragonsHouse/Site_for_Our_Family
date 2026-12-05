# Tower Defense + Discord-бот «Tower Guard»: історія правил (ЧЕРНЕТКА дослідження)

Режим: лише читання (git log/show/diff/grep + читання файлів). Нічого не змінювалось, `.env` не читався, тести/скрипти/БД не запускались.
Репозиторій: `<корінь репозиторію>`, гілка `security/safety-patch-b1`, HEAD = `191a441` (merge PR #1, 2026-11-30). Робоче дерево має незакомічені зміни (Safety Patch B1).
Дата дослідження: 2026-12-05.

Умовні позначки джерел:
- `HEAD:path:N` — рядок N у закоміченій версії файла (`git show HEAD:path`).
- `WT:path` — робоче дерево (не закомічено).
- `<hash>:path` — файл у вказаному коміті.

> **Головне застереження щодо доказів.** У цьому репозиторії майже всі коміти мають лише однорядковий subject без тіла. Жодного PR-тексту, TODO чи `PROMPT_NEXT_CHAT.md` про Tower Defense немає (`chrome_app/TODO.md` і `chrome_app/PROMPT_NEXT_CHAT.md` стосуються лише Quant RP Helper; grep по «tower/вишк/KD/capter» там порожній). Тому «рішення власника» у строгому сенсі підтверджені дуже слабо; найсильніші докази — **тести, що фіксують правило**, коментар у міграції 027, `README.md` (коміт `181131b`) і нетрекані документи B1 (`docs/DECISIONS.md`, `openspec/…`). Усе інше — «поведінка, що просто є в коді».

---

## 1. Таблиця доказів (історія, релевантна Tower Defense / Tower Guard)

Усі хеші — з `git log` цього репозиторію (70 комітів). Дати — author date.

| Дата | Хеш | Subject | Що стосується Tower |
|---|---|---|---|
| 2026-07-22 | `2d0b144` | feat: establish Dragon House baseline | Базова лінія; `channel-allowlist` (`isAllowedChannel`) з'явився вже тут (за `git log -S isAllowedChannel`). Tower ще немає. |
| 2026-07-28 | `494768d` | Build Dragon Tower Defense and Fire Guard | **ПЕРШИЙ tower-імплементація (СТАРА МОДЕЛЬ).** Лише `chrome_app` (фронтенд): `tower-defense-service.ts` (804 рядки), `-models.ts`, `-state.ts`, `-mock-data.ts`, `-repository.ts`, `dragon-tower-defense.tsx`, тест `chrome_app/tests/dragon-tower-defense.test.ts` (13 тестів). Жодного backend/БД/Discord. |
| 2026-07-30 | `9da8081` | feat(ui): add Dragon Room Shell navigation foundation | Лише правка фронтового тесту навігації. |
| 2026-09-04 | `2298c61` | feat: finalize family hub production flows and discord orchestration | **Перехід на backend-модель.** Додає міграції `014_tower_defense_foundation.sql`, `015_seed_family_towers.sql`, `016_family_events_domain.sql`, `019_…`, `025_discord_orchestration_foundation.sql`; `dragon-house-backend/src/tower-defense/*` (service, repository, pg-repository, models, errors, тести), `routes/family-tower-defense.ts`, `discord/orchestration-service.ts` (кнопки `dh:t:*`, слеш-команда `tower`), `calendar/family-calendar-service.ts`; фронт: `lib/family-tower-defense-backend-*.ts`. |
| 2026-09-09 | `e36e092` | fix: preserve tower defense cancellation timing | `cancelDefense`: `endedAt` ставиться лише якщо `now >= startsAt`; тест тепер перевіряє `endedAt: null`. Єдиний tower-коміт із «поведінковим» subject. |
| 2026-09-28 | `32cea77` | Revision | **Перша версія Tower Guard Auto Sync** (`discord/tower-guard-auto-sync-service.ts`, `discord/tower-message-parser.ts`+тест) і `DISCORD_TOWER_SYNC_*` у `env.ts`/`.env.example`. Прямі SQL-записи з сервісу через `pg.Pool`. |
| 2026-10-07 | `181131b` | feat: complete Dragon House concurrency and real backend e2e | **Друга (поточна закомічена) модель Tower Guard**: міграції `027_tower_discord_import_hardening.sql`, `028_kd_treasury_concurrency_audit.sql`, `029_…`; trusted-джерела (`DISCORD_TRUSTED_*`), `DISCORD_TOWER_CAPTER_ROLE_ID`, `DISCORD_TOWER_KD_REMINDER_INTERVAL_SECONDS`; reconcile в `TowerDefenseService`/репозиторіях; `PATCH /family/towers/:id/cooldown`; README-розділ про межі Discord-автоматизації; парсер: українські тексти і явна мітка КД. |
| 2026-11-19 | `1579419`, `0204452` | refactor(backend): extract query parameter parsers; chore(frontend): remove unreachable family code | Рефакторинг без зміни правил (`family-tower-defense.ts`, `tower-defense-service.ts` на фронті). |
| 2026-11-21 | `48e3392`, `65dcb95`, `0ad0ac9` | security(auth/discord/audit)… | Safety Patch A; Tower напряму не змінюють. |
| 2026-11-30 | `191a441` | Merge pull request #1 from DragonsHouse/security/safety-patch-a | Поточний HEAD. |
| (не закомічено) | — | Safety Patch B1 | `src/tower-defense/*`, `src/discord/tower-guard-auto-sync-service.ts`, нові `tower-guard-reconciliation.pg.test.ts`, `openspec/changes/verify-safety-patch-b1/…`, `docs/*`. |

Міграції, що формують схему/правила (усі закомічені):

| № | Файл | Коміт | Ефект |
|---|---|---|---|
| 014 | `014_tower_defense_foundation.sql` | `2298c61` | Таблиці `family_towers`, `family_fire_guard_roster`, `family_tower_defenses`, `…_responses`, `…_attendance`; CHECK-и статусів/результатів/відповідей/відвідуваності; `commander_family_member_id NOT NULL`; `min ≤ recommended ≤ max`; унікальні індекси `event_projection_key`, `sync_idempotency_key`, `(external_source, external_id)`, `(defense_id, family_member_id)` для відповідей і відвідуваності. |
| 015 | `015_seed_family_towers.sql` | `2298c61` | Сид вишок з мок-даних фронтенду (`external_source='frontend_mock_seed'`). |
| 016 | `016_family_events_domain.sql` | `2298c61` | Домен `family_events` (календар). |
| 025 | `025_discord_orchestration_foundation.sql` | `2298c61` | `source_module` допускає `tower_defense` для Discord-оркестрації (публікація/кнопки). |
| 027 | `027_tower_discord_import_hardening.sql` | `181131b` | `commander_family_member_id` стає NULLABLE. Коментар у файлі: «External Discord tower cards do not always contain a trusted commander identity, so the domain must allow an unknown commander instead of inventing one.» |
| 028 | `028_kd_treasury_concurrency_audit.sql` | `181131b` | Таблиця `family_tower_cooldown_states` (стан КД + стан нагадувань), `family_audit_log.actor_type` (`user/system/discord`), плюс казначейські зміни (поза темою). Коментар: «Final pre-manual-QA hardening». |

Тести, що фіксують правила (назви `it(...)`):
- Фронт (стара модель, `494768d`): `keeps response and attendance separate`; `enforces valid status transitions and rejects invalid transitions with domain errors`; `validates create/edit time ranges and commander assignment`; `supports start, complete, cancel and duplicate active-defense guards`; `projects and reconciles linked Dragon Events without duplicates`; `calculates readiness, statistics and history-ready completion output`; `renders Fire Guard roster from members and keeps manual mock availability explicit`.
- Фронт (зміни `2298c61`): `renders Fire Guard roster… while production UI avoids mock wording`; `treats backend empty defense list as authoritative and does not fallback on production backend failure`; `uses authenticated backend routes and prevents backend mutation local fallback`; `rejects malformed backend JSON and maps unknown enums safely`.
- Backend HEAD (`tower-defense-service.test.ts`): `requires manager permissions to create defenses and validates tower/member/counts`; `lets a member respond and withdraw only their own response`; `blocks impossible transitions and completes with computed completion output`; `requires an active response before attendance and allows commander management`; `cancels open defenses but not closed defenses`; `reconciles Discord tower guard signals through the domain service without inventing commander`; `does not close stale Discord defenses when reconciliation confidence is degraded`; `closes stale Discord defenses only for a confident complete snapshot`; `creates one KD reminder candidate for missing KD and suppresses duplicate polls`; `resets KD reminder eligibility after a valid cooldown appears`.
- Backend HEAD: `tower-message-parser.test.ts` (4 тести: `accepts Dragon tower-only cooldown cards`, `uses Ukrainian status copy…`, `parses cooldown only from an explicit cooldown label`, `does not invent cooldown from unrelated timestamps`); `discord-service.test.ts` → `isTrustedDiscordSource` (3 тести); `config/env.test.ts:63` `parses trusted Discord ingestion identities without hardcoding them`; `calendar/family-calendar-service.test.ts:12` `projects standalone events, tower defenses and quests without inserting tower defenses as events`.
- Backend WT (B1, не закомічено): див. §3.9.

---

## 2. СТАРА модель (коміт `494768d`, 2026-07-28; лише фронтенд, мок-дані)

Джерело: `494768d:chrome_app/entrypoints/dashboard/family/tower-defense-service.ts`, `…-models.ts`, `chrome_app/tests/dragon-tower-defense.test.ts`. Усе нижче — **поведінка коду + тести**, без жодного письмового рішення власника.

1. **Статуси/результати.** `draft | scheduled | gathering | active | completed | cancelled`; результат `pending | defended | lost | cancelled`. Переходи (`DRAGON_TOWER_DEFENSE_TRANSITIONS`): `draft→{scheduled,cancelled}`, `scheduled→{gathering,cancelled}`, `gathering→{active,cancelled}`, `active→{completed,cancelled}`, `completed→∅`, `cancelled→∅`. Тобто термінальні стани незворотні вже в старій моделі.
2. **Хто може.** Жодної перевірки прав: усі функції — чисті доменні функції без `auth`. «Хто» — лише поля (`createdByMemberId`, `completedByMemberId`, `confirmedByMemberId`).
3. **Відповідь vs відвідуваність.** Окремі списки: `responses` (`no-response | available | joining | confirmed | unavailable`, джерело `manual|discord|api`) і `attendance` (`unconfirmed | present | late | absent | excused`, з `confirmedByMemberId`, `contribution`). Тест `keeps response and attendance separate`. `confirmDragonDefenseAttendance` **не вимагає** попередньої відповіді і не перевіряє, хто підтверджує.
4. **Командир.** Обов'язковий (`commanderMemberId`); `assignDragonDefenseCommander` кидає `missing_commander`, якщо порожній id. Жодних обмежень за рангом/роллю.
5. **Склад і кількості.** `minimumGuardCount / recommendedGuardCount / maximumGuardCount` — лише поля, **без валідації порядку**. Лічильники: `participantCount` = відповіді, крім `no-response`/`unavailable`; `confirmedCount` = лише `confirmed`. «Готовність» (`calculateDragonDefenseReadiness`): рахує `confirmed+joining`; `0 → critical`, `< minimum → insufficient`, `≥ recommended → reinforced`, інакше `ready`. `maximum` використовується лише як `maxParticipants` у проєкції в подію.
6. **Ростер Fire Guard.** Будується з учасників (`buildDragonFireGuardRoster`): роль виводиться з `rankLevel` (`≥5 commander`, `≥4 vanguard`, `≥2 support`, інакше `reserve`); доступність — **мок/ручна** (`manual-online`, `mock-available`, …) за статусом онлайн; режим `mock_manual`. Тест явно називає це «manual mock availability explicit».
7. **Дублікати.** `preventDuplicateActiveDefenseForEvent`: не більше однієї «живої» (`scheduled|gathering|active`) оборони на `eventId` (`duplicate_active_event`).
8. **Календар/Події.** `projectTowerDefenseToDragonEvent` + `reconcileTowerDefenseEvent`: оборона проєктується в `DragonEvent` зі `stableEventKey = tower-defense:<defenseId>`; дублі прибираються за `id` та `stableEventKey`; нагадування-за-замовчуванням `30` і `5` хв, канали `hub/popup/discord`. Календар — споживач Event Engine (тест `keeps Calendar as an Event Engine consumer…`).
9. **Редагування.** Дозволено лише у `draft|scheduled|gathering` (`not_editable`).
10. **Скасування.** З `draft|scheduled|gathering|active`; ставить `result='cancelled'`, `endedAt = endedAt ?? now` (без урахування, чи вже почалось).
11. **Discord/Tower Guard.** Немає. Є лише поле `discord{guildId,channelId,messageId,voiceChannelId,syncedAt}` у моделі. Немає автосинхронізації, КД-нагадувань, trusted-джерел.
12. **Статистика/нагороди.** `present|late` рахуються «підтвердженою присутністю» (`getDragonTowerDefenseStatistics`, `buildTowerDefenseCompletionOutput`); `leaderboardEligible/statisticsEligible` за замовчуванням `true`.

---

## 3. ПОТОЧНА модель

Позначення: **[R]** = підтверджене продуктове правило (з доказом рішення/правила, не лише код); **[I]** = лише поточна реалізація. Для кожного пункту нижче вказано, на чому ґрунтується мітка. Див. також застереження вгорі: «підтверджене» тут означає «зафіксоване тестом/коментарем/README/OpenSpec», а не «прямий текст власника».

### 3.1 Стани й переходи; хто може тригерити

**[R] (зафіксовано тестом + схемою БД).**
- Набір статусів і результатів збігається зі старою моделлю та закріплений CHECK-ами в `014` та тестом `db/tower-defense-schema.test.ts` (`check (status in ('draft','scheduled','gathering','active','completed','cancelled'))`).
- Таблиця переходів `TRANSITIONS` — `HEAD:dragon-house-backend/src/tower-defense/tower-defense-service.ts:31-38` (ідентична старій). Тест `blocks impossible transitions and completes with computed completion output`: `start` зі статусу, відмінного від `gathering`, дає `INVALID_TRANSITION`.
- `completed` і `cancelled` — термінальні: `completeDefense` лише з `active` (`:224`), `cancelDefense` відхиляє `completed|cancelled` (`:254`); тест `cancels open defenses but not closed defenses`. Додатково, B1 забороняє Discord-синхронізації «відкривати» термінальні стани (див. §3.9).
- `cancel` не ставить `endedAt`, якщо оборона ще не почалась (`:257-260`, коміт `e36e092`, тест перевіряє `endedAt: null`).

**[I] (код без окремого свідчення рішення).**
- Права (`HEAD:…/tower-defense-service.ts:317-334`): читання — будь-який `auth.status === 'active'`; «менеджер» = `role==='owner'` **або** `rank >= 8` **або** permission `manage_events` **або** `manage_family_quests`; на рівні конкретної оборони — менеджер **або** її командир (`defense.commanderFamilyMemberId === auth.familyMemberId`).
  - Створення оборони (`createDefense`) і зміна КД вежі (`updateTowerCooldown`) — лише менеджер.
  - Редагування (`updateDefense`), `confirmAttendance`, `startDefense`, `completeDefense`, `cancelDefense` — менеджер або командир цієї оборони.
  - `respond` — кожен активний член за себе; за іншого — менеджер/командир (`:167`); `withdrawResponse` — лише власна відповідь.
  - Це правило існувало вже в `2298c61` (diff `2298c61..HEAD` для service містить лише рядок `endedAt`), тобто з 2026-09-04. Тест `requires manager permissions…` і `blocks ordinary members from writes but allows response to self` (route-тест) його фіксують, але **чому саме `rank >= 8` і `manage_family_quests`** — письмового обґрунтування немає.
- `PATCH /family/tower-defenses/:id` приймає поле `status` і `result` (`updateDefenseSchema` = `createDefenseSchema.partial() + result`), а `updateDefense` у сервісі **не викликає `assertTransition`** (лише перевіряє, що поточний статус у `draft|scheduled|gathering`, `:150`). Тест використовує цей шлях для `scheduled→gathering`. Чи може менеджер таким чином виставити `completed/cancelled` в обхід `complete/cancel` — з коду не перевірено (див. §5).
- Discord-кнопки/команда `tower` викликають ті ж сервісні методи (`discord/orchestration-service.ts:373-404`, `:493-514`) від імені прив'язаного Hub-акаунта, тобто права ті ж.

### 3.2 Відповідь (response) vs Відвідуваність (attendance)

**[R] (тест `keeps response and attendance separate` у старій моделі; `requires an active response before attendance…` у новій; окремі таблиці в 014).**
- Відповідь: `no-response | available | joining | confirmed | unavailable` (`family_tower_defense_responses`, унікально `(defense_id, family_member_id)`, upsert). Відвідуваність: `unconfirmed | present | late | absent | excused` (`family_tower_defense_attendance`, окрема таблиця, поля `confirmed_by_family_member_id`, `confirmed_at`, `score/damage_blocked/supplies_used`).
- **Нове в backend:** відвідуваність можна виставити тільки учаснику з активною відповіддю — не `no-response` і не `unavailable` (`HEAD:…/tower-defense-service.ts:192-198`, код `INVALID_ATTENDANCE_MEMBER`, тест `requires an active response before attendance and allows commander management`).
- Хто підтверджує відвідуваність: менеджер або командир оборони (`:190`); `confirmed_by` = користувач-автор запиту (`:202`). Сам учасник свою відвідуваність не ставить.
- «Присутніми» (для нагород/статистики/`participantIds`) рахуються `present` та `late` (`calculateDerivedCounts`, `buildCompletionOutput`, `:336-361`; те ж у старій моделі).

**[I].** `respond` заборонено для `completed|cancelled` (`:169-171`); у старій моделі такої перевірки не було. `withdrawResponse` = запис `no-response`, а не видалення рядка (`pg…removeResponse`). Відвідуваність можна виставляти навіть у `draft/scheduled` (немає перевірки статусу в `confirmAttendance`) — тестом не охоплено.

### 3.3 Командир

**[R]** (коментар у `027` + тест `reconciles Discord tower guard signals … without inventing commander`):
- Для оборон, створених руками (Hub API), командир **обов'язковий** і має існувати в `family_members` (route-схема `commanderFamilyMemberId: z.string().min(1)` — `HEAD:…/routes/family-tower-defense.ts:34`; `assertMemberExists`, `MEMBER_NOT_FOUND`).
- Для оборон, імпортованих із Discord, командир **може бути відсутнім (NULL)**: «не вигадувати» командира (`027`). Автор запису (`created_by_family_member_id`) = системний актор `DISCORD_TOWER_SYNC_ACTOR_MEMBER_ID` (тест перевіряє `commanderFamilyMemberId: null`, `createdByFamilyMemberId: 'owner-id'`).

**[I].** Призначити/змінити командира можна лише через загальний `PATCH` оборони у `draft|scheduled|gathering` (менеджер або поточний командир); окремого endpoint (як `assignDragonDefenseCommander` у старій моделі) немає. Вимог до командира (ранг, роль у `family_fire_guard_roster`) у бекенді не знайдено.

### 3.4 Склад, «стеки»/кількості гвардійців, ростер

Слів «стек/stack/каптер(ки)» у tower-коді, міграціях і README **не знайдено** (grep по HEAD). Є лише `minimum/recommended/maximum_guard_count`.

**[R] (схема + `INVALID_GUARD_COUNTS`).**
- `0 < min ≤ recommended ≤ max` — CHECK у `014` та `validateCreateOrUpdate` (`HEAD:…/tower-defense-service.ts:289-294`); тест `requires manager permissions… validates tower/member/counts`. У старій моделі валідації порядку не було.

**[I].**
- Імпортована з Discord оборона отримує жорстко задані `min=1, recommended=1, max=3` (`HEAD:…/pg-tower-defense-repository.ts:631`; `…/tower-defense-repository.ts:335-337`). Звідки взято `3` — свідчень немає.
- `maximumGuardCount` ніде не застосовується до відповідей: `respond` не перевіряє ліміт (не знайдено в service/repository). Це лише довідкове поле та валідація порядку.
- Лічильники в DTO: `participantCount` (відповіді, крім `no-response`/`unavailable`), `confirmedCount` (`confirmed`), `presentCount` (`present|late`) — `calculateDerivedCounts` (`:336-342`). Обчислення «готовності» (readiness) зі старої моделі **в backend-сервісі відсутнє**. У Discord-повідомленні показуються «йдуть» (`joining+confirmed`), «підтвердили» (`confirmed`) та `presentCount/minimumGuardCount` (`discord/message-renderer.ts` `renderTowerDefenseMessage`).
- Ростер Fire Guard: у backend це **постійна таблиця** `family_fire_guard_roster` (ролі `commander|vanguard|driver|scout|support|reserve`, статус `active|reserve|resting|unavailable`), що читається `GET /family/fire-guard-roster` (з Discord-id з `discord_account_links`). Ендпойнта для керування ростером у `routes/family-tower-defense.ts` не знайдено (лише `GET`, рядок 228). Ростер **ніде не обмежує** хто може відповісти на оборону (відповідь доступна будь-якому активному члену). У старій моделі ростер виводився з рангів та мок-доступності.

### 3.5 Автоматичний імпорт із довірених Discord-ботів; Tower Guard Auto Sync

**[R] (README `181131b`: «Discord may ingest trusted Dragon House operational messages only from configured trusted bot/application/webhook IDs»; «Operational Discord ingestion requires an allowlisted channel and configured trusted source identity»; тести `isTrustedDiscordSource`, `env.test.ts:63`).**
- Довіра: `DISCORD_TRUSTED_BOT_USER_ID`, `DISCORD_TRUSTED_APPLICATION_ID`, `DISCORD_TRUSTED_WEBHOOK_ID` (`src/config/env.ts:31-33`). Повідомлення довірене, якщо збігається **будь-який** налаштований id (author.id / applicationId / webhookId); якщо не налаштовано жодного — **не довірене нічого** (`discord/discord-service.ts` `isTrustedDiscordSource`, ~рядки 510-523; тест `rejects random members and unconfigured trust`). Значення id у репозиторії не зберігаються (тест «without hardcoding them»).
- Канал: лише `DISCORD_TOWER_GUARD_CHANNEL_ID` і лише якщо він у allowlist (`discord/channel-allowlist.ts`: allowlist = усі непорожні значення `config.discord.channels.*`; `fetchTowerGuardMessages`, ~рядок 386-411). Тобто allowlist фактично = «налаштовані канали», окремого списку немає.
- Важливо: у `32cea77` (перша версія) фільтра довірених джерел **не було** — парсився будь-який автор у каналі; `isTrustedDiscordSource` додано в `181131b` (`git log -S isTrustedDiscordSource`).

**[I] (код Auto Sync, `WT:src/discord/tower-guard-auto-sync-service.ts`, у цій частині збігається з HEAD).**
- Вмикається: `DISCORD_TOWER_SYNC_ENABLED` (за замовчуванням `false`) **і** `botToken` **і** `guildId` **і** канал tower-guard **і** `towerDefenseService` (`shouldRun`, рядки 151-159).
- Інтервал: `DISCORD_TOWER_SYNC_INTERVAL_SECONDS`, за замовчуванням 60, межі 30..86400; ліміт повідомлень `DISCORD_TOWER_SYNC_MESSAGE_LIMIT`, за замовчуванням 100, межі 1..500 (`env.ts:71-73`). Перший запуск одразу при `start()`; запуски не перетинаються (`running`).
- Системний актор: `DISCORD_TOWER_SYNC_ACTOR_MEMBER_ID` **обов'язковий**; без нього лог `…no_configured_system_actor` і вихід (рядки 44-48). У `32cea77` був fallback на «першого owner/найвищий ранг» — його прибрано в `181131b`.
- Відбір сигналів: беруться лише повідомлення не старші за **7 діб** (`CURRENT_TOWER_SIGNAL_MAX_AGE_MS`, час = `editedAt ?? createdAt`); найновіше повідомлення на кожен номер вежі (`fetchTowerGuardMessages` групує за `towerNumber`, сортуючи за `createdTimestamp`). У `32cea77` додатково обрізало до 3 сигналів (`.slice(0, 3)`) — у поточній версії цього немає.
- Впевненість знімка (`reconciliationConfidence`, рядки 174-178): `degraded`, якщо немає жодного актуального сигналу **або** `fetchedCount >= requestedLimit`; інакше `complete`. Якщо після фільтра 7 діб сигналів 0 — reconcile **взагалі не викликається** (лише попередження `…degraded_empty_snapshot`).
- `closeStale` (`HEAD:…/tower-defense-service.ts:110-111`): `closeStale = (confidence === 'complete') && (унікальних сигналів > 0)`. При `degraded` залишається попередження `Snapshot confidence is degraded; stale defenses were left unchanged.`, результат `state:'degraded'`. Тести: `does not close stale Discord defenses when reconciliation confidence is degraded`, `closes stale Discord defenses only for a confident complete snapshot`.
- Відображення сигналу → оборона (`HEAD:…/pg-tower-defense-repository.ts:601-603, 631`): `protectionDown → status 'active', priority 'critical', phase 'combat'`; інакше `status 'gathering', priority 'high', phase 'signal'`; `external_source='discord_tower_guard'`, `external_id='tower:<N>'`, `sync_idempotency_key='discord-tower-guard:tower:<N>'`, `event_projection_key='tower-defense:discord:tower:<N>'`, `wave=1`, `startsAt = messageCreatedAt`, `title='Оборона Вишка №N'`. `metadata.parserVersion` жорстко `1` (є і в memory-репо, `…/tower-defense-repository.ts:296`); механізму версій парсера, окрім цього числа, немає.
- Вежа створюється/оновлюється за кодом `NO-<N>` (`tower_code`), `external_source='discord_tower_guard'`.
- Парсер (`discord/tower-message-parser.ts`): номер вежі з «Вишка/Vyshka/Vishka/Tower №N»; `protectionDown` за «захист впав / protection down / shield down»; `cooldownNeedsUpdate` за «оновити КД/CD / update cooldown»; **КД-час береться лише з мітки** (`кд|kd|cd|cooldown|відкат|перезарядка` ≤80 символів перед `<t:UNIX:x>`) — тести `parses cooldown only from an explicit cooldown label`, `does not invent cooldown from unrelated timestamps` (коміт `181131b`; у `32cea77` брався будь-який `<t:…>`).

### 3.6 КД-нагадування відповідальним («каптерам»)

**[R] (README `181131b`: «`DISCORD_TOWER_CAPTER_ROLE_ID` for targeted KD reminders; never use `@everyone`/`@here`»; тести service `creates one KD reminder candidate…`, `resets KD reminder eligibility…`).**
- Адресат — **роль** Discord `DISCORD_TOWER_CAPTER_ROLE_ID` (згадка `<@&roleId>` з `allowedMentions:{roles:[roleId], parse:[]}` — `@everyone/@here` неможливі); повідомлення йде в канал tower-guard (`auto-sync-service.ts:90-149`). Слова «каптерики» у коді немає; відповідність «capter role = ті, кого треба нагадати» — з імені змінної й README.
- Інтервал: `DISCORD_TOWER_KD_REMINDER_INTERVAL_SECONDS`, за замовчуванням 3600, межі 300..86400 (`env.ts:76`).
- Дедуп: тест на 10 хвилинних опитувань підряд після `sent` → 0 нових кандидатів; після появи валідного КД і подальшої втрати КД — знову 1 кандидат.

**[I] (деталі реалізації).**
- Стан КД окремо від оборони: `family_tower_cooldown_states` (028): `cooldown_status current|stale|missing`, `source discord|hub|system`, `missing_condition_key`, `last_kd_reminder_at/reason/result(sent|failed|skipped)/error`, `reminder_cycle_resolved_at`.
- Статус КД (`cooldownState`, `HEAD:…/pg…:764-769`): `missing`, якщо немає `cooldownAt` або картка вимагає оновлення КД; `stale`, якщо `cooldownAt ≤ now`; інакше `current`.
- Умова нагадування в PostgreSQL (`pg…:728-735`): статус ≠ `current` **і** є `missing_condition_key` **і** (ніколи не нагадували **або** КД вирішувався пізніше за останнє нагадування **або** з останнього нагадування минув інтервал). Тобто **в PG нагадування повторюється кожен інтервал, поки КД відсутній/протермінований**.
- Умова в memory-репозиторії (`…/tower-defense-repository.ts:365-380`) відрізняється: кандидат лише коли `missingConditionKey` змінився і нагадування не заблоковане інтервалом → **без повторів для тієї ж умови**. Ці дві реалізації розходяться; тест покриває лише memory-репо в межах <1 години (див. §5).
- `recordTowerKdReminderDelivery` пише `last_kd_reminder_at = now` для **будь-якого** результату (`sent|failed|skipped`, `pg…:405-416`), отже і `skipped` (немає каналу/ролі), і `failed` пригнічують наступну спробу на інтервал.
- За один запуск надсилається не більше **3** нагадувань (`candidates.slice(0, 3)`, `auto-sync-service.ts:97`); решта лишаються без запису і потрапляють у наступний цикл. Попередження `…reminder_limited`.
- Ручне встановлення КД з Hub: `PATCH /family/towers/:towerId/cooldown` (лише менеджер), оптимістична конкурентність `expectedUpdatedAt` (409 `TOWER_COOLDOWN_VERSION_CONFLICT`), `source='hub'`, запис у `family_audit_log` (`tower_kd_updated`).

### 3.7 Захист від дублікатів і неповних знімків

**[R] (унікальні індекси в 014 + тести).**
- Дубль оборони для одного сигналу неможливий: unique `(external_source, external_id)` та `sync_idempotency_key`, `event_projection_key`. Дубль відповіді/відвідуваності на учасника: unique `(defense_id, family_member_id)` + upsert; `idempotency_key` unique.
- Дублі сигналів у знімку схлопуються (`uniqueLatestSignals` за номером вежі, перемагає пізніший `editedAt ?? createdAt`; `HEAD:…/tower-defense-service.ts:370-377`, попередження `Duplicate tower signals were collapsed`).
- Неповний знімок: `confidence='degraded'` ⇒ stale-оборони **не закриваються** (див. §3.5); тест `does not close stale…degraded`.
- B1 додатково: `pg_advisory_xact_lock` на весь reconcile (серіалізація), тест `keeps Discord retries and concurrent reconciliation idempotent` і PG-тест `survives many overlapping reconciliations…`.

**[I].** Якщо знімок порожній (сигналів 0) — сервіс не викликається. Перевірка «обрізаності» (`fetchedCount >= requestedLimit`) порівнює кількість **розпарсених унікальних вишок** з лімітом **сирих повідомлень** (див. §5). Формулювання причини закриття: `closedReason: 'not_present_in_confident_discord_tower_guard_snapshot'`, `closedByDiscordTowerSync: true`.

### 3.8 Зв'язок із календарем і Dragon Events

**[R] (тест `projects standalone events, tower defenses and quests without inserting tower defenses as events`, `calendar/family-calendar-service.test.ts:12`).**
- Оборона **не вставляється як подія** в `family_events`; календар (`FamilyCalendarService`, `GET /family/calendar`) агрегує на льоту три джерела: `family_events`, `tower_defense`, `family_quests`. Для оборони елемент має `id = 'tower_defense:' + event_projection_key`, `sourceModule:'tower_defense'`, `status`, `type:'tower_defense'`, `metadata{eventProjectionKey, result, towerId, towerCode, towerName, commanderFamilyMemberId}` (`HEAD:dragon-house-backend/src/calendar/family-calendar-service.ts:61-78`). Це розходиться зі старою моделлю (оборона→`DragonEvent` зі `stableEventKey`).
- `event_projection_key`: NOT NULL UNIQUE (014); для ручних оборон `tower-defense:<uuid>` (`service:141`), для Discord — `tower-defense:discord:tower:<N>`. Нагороди/досягнення використовують `rewardSource.sourceKey = tower-defense:<defenseId>` (`buildCompletionOutput`, `:355-359`).
- `family_events` є окремим доменом (016), `source_module` для Discord-оркестрації включає `family_events` і `tower_defense` (025).

**[I].** Нагадування «за 30 і 5 хв до початку» зі старої проєкції (`notifications.reminders`) у backend-календарі/сервісі я не знайшов; єдині нагадування в backend — КД-нагадування (3.6). Публікація оборони в Discord (`publishTowerDefense`, кнопки `dh:t:respond|withdraw|start|complete|cancel|details`, команда `tower`) — окремий механізм оркестрації (`2298c61`), після кожної ручної мутації роут викликає `syncTowerDiscordProjection`.

### 3.9 Збереження ручних (Hub) рішень і термінальних станів; що додає Safety Patch B1

Контекст: B1 — **незакомічений** патч (`git status`: змінені `pg-tower-defense-repository.ts(+test)`, `tower-defense-repository.ts`, `tower-defense-service.test.ts`, `routes/family-tower-defense.ts`, `discord/tower-guard-auto-sync-service.ts`; нові `tower-guard-reconciliation.pg.test.ts`, `openspec/…`, `docs/…`).

**Що є в закоміченому HEAD.** Reconcile **перезаписує** наявну оборону з тим самим `(external_source, external_id)` без жодних захистів: upsert оновлює статус/опис/пріоритет/фазу/канал/повідомлення (`HEAD:…/pg…:633-648`), не дивлячись на термінальний статус, на новизну сигналу чи на ручні правки; upsert КД перезаписує будь-яке джерело, зокрема `hub` (`pg…:713-727`); закриття stale не дивиться на ручні правки і час сигналу (`pg…:670-690`); немає блокування між паралельними запусками. (Єдине, що вже було: `closeStale` лише при `complete` — `service:110`.)

**Що додає B1 (WT, видно в `git diff`):**
1. **Серіалізація:** `select pg_advisory_xact_lock(hashtext('dragon-house:tower-guard-reconciliation'))` на початку транзакції reconcile (`pg…reconcileExternalTowerGuardSignals`).
2. **Термінальні стани недоторкані:** `where family_tower_defenses.status not in ('completed','cancelled')` у `upsertTowerGuardDefense`; у memory-репо `shouldApplyExternalTowerSignal` повертає `false` для `completed|cancelled`. Тести: `never reopens a terminal Discord defense (completed|cancelled)` (service) і PG-тест `never reopens a %s defense`.
3. **Старіші Discord-дані не перекривають новіші:** порівняння `lastDiscordMessageAt` (`editedAt ?? createdAt`); тест `ignores older Discord messages and preserves newer Hub edits`; PG `ignores Discord data older than what was already applied`. Те ж для КД (`excluded.metadata->>'lastDiscordMessageAt' >= …`).
4. **Ручні (Hub) правки захищені:** оборона вважається відредагованою в Hub, якщо `updated_at > coalesce(synced_at, created_at)` → Discord її більше не оновлює (`updated_at <= coalesce(synced_at, created_at)`); КД з `source = 'hub'` не перезаписується Discord'ом (`where source <> 'hub'`; тест `preserves a Hub-owned cooldown when reconciling Discord signals`; PG `does not overwrite a Hub-owned cooldown`). Наслідок, названий у `docs/audits/B1-verification-report.md` як F7: оборона, змінена в Hub після синхронізації, **назавжди «заморожена»** для Discord (fail-safe).
5. **Консервативне закриття stale (`closeStale`):** закриває лише оборони, що (a) `discord_tower_guard`, (b) у `scheduled|gathering|active`, (c) не редагувались у Hub після синхронізації, (d) їхній останній Discord-сигнал **не новіший** за найновіший сигнал у знімку (`coalesce(lastDiscordMessageAt, starts_at) <= snapshotTimestamp`); тест `does not close a defense newer than an otherwise complete stale snapshot`; PG `closes only unedited, Discord-sourced defenses that are absent from a newer snapshot`.
6. `tower-guard-auto-sync-service.ts` (B1): у логи й у `last_kd_reminder_error` більше не пишеться текст помилки (`errorType: error.name`, `error: 'discord_delivery_failed'`) — санітизація, не зміна правил.
7. `routes/family-tower-defense.ts` (B1): `Router()` → `createAsyncRouter()` (обробка async-помилок) — поведінки оборон не змінює.

**Статус доказів B1.** Специфікація `openspec/changes/verify-safety-patch-b1/specs/tower-defense-discord-reconciliation/spec.md` формулює п.2-5 як вимоги; `docs/DECISIONS.md` позначає «B1: NO COMMIT / NO PUSH / NO MERGE / NO DEPLOY до фінального погодження» як **Погоджено (Directive)**, а ROADMAP описує B1 як «Discord claim, idempotency, **Tower terminal states**, async-помилки» з «порядком із директиви власника». Отже: сам **напрямок** «термінальні стани Tower не можна відкривати синхронізацією» має слід директиви власника (в ROADMAP), але **деталізація правил 3-5** (порядок за часом, `updated_at > synced_at` = «Hub-редагування», умова stale-close за часом знімка) у документах позначена лише як цільова поведінка B1; окремого «Погоджено» саме на ці деталі немає. Звіт `B1-verification-report.md` стверджує перевірку на PG (423 passed) і мутаційну перевірку 10 захистів, і прямо зазначає: Playwright real-backend E2E (задача 4.5) і реальний Discord **не перевірялись**. Я ці прогони не відтворював.

---

## 4. Відмінності стара → поточна модель

| # | Аспект | Стара (`494768d`, фронтенд-мок) | Поточна (HEAD + B1) |
|---|---|---|---|
| 1 | Де живе логіка | Лише `chrome_app`, мок-репозиторій | Backend + PostgreSQL — джерело істини (README `181131b`); фронт читає через `lib/family-tower-defense-backend-*` без локального fallback при мутаціях (тест `prevents backend mutation local fallback`) |
| 2 | Статуси/переходи | Ті ж 6 статусів, та ж таблиця переходів | Без змін (`service:31-38`), плюс CHECK у БД |
| 3 | Права | Немає | Менеджер (owner / rank ≥ 8 / `manage_events` / `manage_family_quests`) або командир цієї оборони; читання — активний член |
| 4 | Відповідь за іншого | Будь-хто (немає перевірок) | Лише менеджер/командир; власну відповідь — будь-який активний член |
| 5 | Відвідуваність | Без вимоги відповіді, без перевірки автора | Потрібна активна відповідь (≠`no-response`/`unavailable`); ставить менеджер/командир |
| 6 | Відповідь на закриту оборону | Дозволено (перевірки немає) | Заборонено (`completed|cancelled` → `INVALID_TRANSITION`) |
| 7 | Командир | Обов'язковий, окрема операція `assignCommander` | Обов'язковий для ручних; **NULL допустимий** для Discord-імпорту (027); окремої операції немає, зміна через PATCH |
| 8 | Кількості гвардійців | Без валідації | `0<min≤rec≤max` (БД + сервіс); для імпорту `1/1/3`; `max` не застосовується |
| 9 | Готовність (readiness) | `critical/insufficient/ready/reinforced` | У backend-сервісі відсутня; у Discord показується `presentCount/min` |
| 10 | Ростер Fire Guard | Виводиться з рангів + мок-доступність | Таблиця `family_fire_guard_roster` (ролі/статуси) через GET; керування в API не знайдено |
| 11 | Дублікати | 1 «жива» оборона на `eventId` | DB-унікальність `event_projection_key`, `(external_source, external_id)`, ідемпотентні ключі; `(defense, member)` upsert |
| 12 | Календар/події | Оборона → `DragonEvent` (`stableEventKey`), нагадування 30/5 хв | Оборона не створює `family_events`; календар агрегує проєкцію за `event_projection_key`; нагадувань старту не знайдено |
| 13 | Скасування | `endedAt = endedAt ?? now` завжди | `endedAt` ставиться лише якщо `now ≥ startsAt` (`e36e092`) |
| 14 | Discord | Лише поля в моделі | Публікація/кнопки/команда (`2298c61`); автоімпорт Tower Guard (`32cea77`→`181131b`) |
| 15 | Довіра до джерела | — | `32cea77`: будь-який автор у каналі; `181131b`: тільки trusted bot/app/webhook + allowlist каналу |
| 16 | Парсер | `32cea77`: назва `Vishka No<N>`, англ. тексти, КД = будь-який `<t:…>` | `181131b`: `Вишка №<N>`, українські статуси, КД лише з мітки; `parserVersion:1` у метаданих |
| 17 | Автосинк: актор | `32cea77`: конфіг-актор, інакше перший owner; актор = **командир** | `181131b`: лише явний актор (інакше стоп); командир = NULL |
| 18 | Автосинк: набір | `32cea77`: топ-3 найновіші сигнали, stale закривається завжди | `181131b`: усі актуальні (≤7 діб) на вежу; `complete/degraded`; `closeStale` лише при `complete` |
| 19 | КД | Немає | Таблиця станів КД (028), ручне встановлення з Hub (409 при конфлікті), нагадування ролі, інтервал, дедуп, аудит |
| 20 | Серіалізація | Немає | B1: advisory lock на reconcile |
| 21 | Термінальні стани vs Discord | Немає (Discord-синку не було); у `32cea77`/HEAD Discord міг повернути `completed/cancelled` оборону в `active/gathering` | B1: `completed/cancelled` не змінюються синхронізацією |
| 22 | Hub-правки vs Discord | Немає | B1: оборона з `updated_at > synced_at` і КД з `source='hub'` не перезаписуються Discord'ом; stale-close їх не чіпає |
| 23 | Порядок за часом | Немає | B1: старіший Discord-сигнал ігнорується |
| 24 | Нагороди | `leaderboardEligible/statisticsEligible`, `rewardIds` на самій обороні | `rewardSource{tower_defense, defenseId, sourceKey}`, `reconcileTowerDefenseRewards` після `complete` (потрібне право керувати нагородами), reward allocations через окремі endpoints |

---

## 5. Відкриті питання (не вгадую)

1. **Хто має право керувати обороною.** Чому саме `rank >= 8`, `manage_events` або `manage_family_quests`, і чому командир може змінювати/скасовувати/завершувати свою оборону? Рішення власника в репозиторії не зафіксовано (правило з `2298c61`).
2. **PATCH зі `status`/`result`.** Чи має менеджер право через `PATCH /family/tower-defenses/:id` виставляти довільний `status` (включно з `completed/cancelled`), оминаючи `TRANSITIONS`/`complete`/`cancel`? `updateDefense` не викликає `assertTransition`; поведінку репозиторію/БД для такого сценарію я не перевіряв.
3. **Нагадування КД: повторюються чи одноразові?** PG-реалізація повторює нагадування кожні `KD_REMINDER_INTERVAL` (поки КД відсутній/протермінований), memory-реалізація (і єдиний тест) — лише один раз на «умову». Який варіант задуманий? Також: чи мають `skipped`/`failed` блокувати наступну спробу на інтервал (зараз блокують).
4. **Ліміт 3 нагадування за запуск** (`slice(0,3)`) — навмисний анти-спам чи тимчасовий?
5. **`complete` vs `degraded`.** Перевірка `fetchedCount >= requestedLimit` порівнює число розпарсених унікальних вишок (результат `fetchTowerGuardMessages`, згрупований за `towerNumber`) з лімітом сирих повідомлень (100). Чи була мета виявляти обрізання історії каналу (тоді вимірюється не те)? Також, чи має порожній знімок (усі сигнали старші за 7 діб) коли-небудь закривати оборони (зараз ні).
6. **Максимум гвардійців.** `maximumGuardCount` (для імпорту `3`) ніде не обмежує відповіді. Чи має обмежувати? Звідки `1/1/3` для Discord-оборон?
7. **Ростер Fire Guard.** Чи мають лише учасники ростера відповідати/підтверджуватись? Хто і як ним керує (API керування не знайдено)? Чи є зв'язок ролі `commander` ростера з командиром оборони?
8. **Readiness.** Чи треба відновити в backend обчислення готовності (`critical/insufficient/ready/reinforced`) зі старої моделі, чи достатньо `presentCount/min`?
9. **Нагадування про початок оборони** (30/5 хв у старій проєкції) — навмисно прибрані чи не перенесені?
10. **Заморожені Hub-правками оборони (F7).** Правка в Hub після синхронізації назавжди відключає Discord-оновлення і stale-close для цієї оборони. Чи це бажана політика, чи потрібен механізм «повернути під Discord»? (Сам звіт B1 визначає це як питання для UX/рев'ю.)
11. **«Каптерики/каптери»** — чи вся відповідальність виражається однією роллю `DISCORD_TOWER_CAPTER_ROLE_ID`, чи потрібна персональна відповідальність за вежі? У коді лише згадка ролі.
12. **Стеки.** Термін «stack/стек» у Tower-коді не знайдено. Якщо в продуктовому уявленні це «складчина/група гвардійців» — маппінг на поля коду (`min/recommended/max`, `confirmedCount`, `presentCount`) потребує підтвердження власника.
13. **Часова зона.** У ручній оборони за замовчуванням БД `'Europe/Kiev'` (014), у Discord-оборонах `'Europe/Kyiv'` (HEAD pg-репо:631; memory:329) — чи це навмисна відмінність?
14. **Вхід порожнього командира в обмеження.** Чи може оборона з `commander = NULL` стартувати/завершуватись лише менеджером (так працює код, бо командир-перевірка не спрацьовує), чи треба призначати командира перед `start`?

---

## 6. Чого не вдалося перевірити

- **Письмові рішення власника щодо Tower Defense:** не знайдено (ні PR-текстів, ні TODO/PROMPT_NEXT_CHAT з tower, ні докладних commit body). `docs/*`, `openspec/*` — нетреканi, створені під час B1; містять директиви лише про B1-процес і напрям «Tower terminal states».
- **Живу поведінку:** нічого не запускалось (тести, БД, Discord, сервер). Твердження B1-звіту про 423 тести, PG-прогін, мутаційну перевірку — відтворено **не мною**, а процитовано з `docs/audits/B1-verification-report.md`.
- **Реальні значення** `DISCORD_TRUSTED_*`, `DISCORD_TOWER_GUARD_CHANNEL_ID`, `DISCORD_TOWER_CAPTER_ROLE_ID`, `DISCORD_TOWER_SYNC_ACTOR_MEMBER_ID`, а також чи ввімкнено `DISCORD_TOWER_SYNC_ENABLED` у реальному середовищі — `.env` не читався (за умовою).
- **Дослівні українські тексти** деяких Discord-повідомлень (нагадування КД, підписи у `message-renderer.ts`) я не відтворював дослівно — консоль показувала їх у зіпсованій кодуванні; змістові твердження робилися за структурою коду.
- **Фронтенд сьогодні:** детально не аналізував `dragon-tower-defense.tsx`/`tower-defense-state.ts` (зміни `2298c61`, `32cea77`, `181131b`, `817a453`); фронт-правила прав і UX-обмеження (напр., що показує кнопки лише менеджеру) не зіставлялись із backend.
- **Дублювання логіки:** `tower-defense-service.ts` на фронті (стара модель) ще існує в HEAD; чи використовується він у продакшені чи лише для мок/профілю — не з'ясовано.
- **`reconcileTowerDefenseRewards`/нагороди:** лише факт виклику після `complete` та вимога права керувати нагородами; конкретні правила нарахування XP/досягнень не досліджувались.
- **Ендпойнт керування ростером** і **запис фактично розрізненого набору `PATCH`-полів у репозиторії** — перевірено лише пошуком по `routes/family-tower-defense.ts` та вибіркових ділянках `pg-tower-defense-repository.ts`; не виключено, що я пропустив кінцеві точки, не охоплені grep-ом.
- Мовна версія парсера й `parserVersion`: поле жорстко `1`, інших версій у історії не знайдено (`git log -S parserVersion` не запускався; перевірено лише поточні файли й diff `32cea77..181131b`).
