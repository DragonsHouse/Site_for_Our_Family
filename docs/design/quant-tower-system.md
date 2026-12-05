# Нова система вишок Quant: архітектура

Статус: **проєкт, не реалізація**. Джерело вимог: бачення власника від 2026-12-05 (`openspec/changes/redesign-quant-tower-system`). Перший безпечний крок: `openspec/changes/fix-tower-episodes-and-kd`. Діаграми Mermaid.

## 1. Чотири незалежні поняття

| Поняття | Що це | Хто змінює |
|---|---|---|
| Вишка (Tower) | фізичний об'єкт сервера, привʼязаний до проєкту Quant і до точки на карті | менеджер (довідник) |
| Утримання (Holding) | сім'я тримає вишку в одному з 3 слотів; історія | підтверджений результат активності |
| Захисний КД (ProtectionPeriod) | період із початком і кінцем, хто підтвердив, чек-лист ремонту | лише явна дія «КД накинуто» |
| Активність (Activity) | епізод захоплення або оборони | організатор, командир |

Правило: жодне з них не змінює інше автоматично; лише через явні сервісні виклики з аудитом. Стан вишки **обчислюється** з рядків і часу, не зберігається прапором.

## 2. ER-діаграма (цільова)

```mermaid
erDiagram
  GAME_PROJECT ||--o{ TOWER : has
  TOWER ||--o{ TOWER_HOLDING : "held in"
  TOWER ||--o{ PROTECTION_PERIOD : "protected by"
  TOWER ||--o{ TOWER_ACTIVITY : "target of"
  TOWER_ACTIVITY ||--o{ ACTIVITY_PARTICIPANT : has
  TOWER_ACTIVITY ||--o{ ACTIVITY_STACK : groups
  ACTIVITY_STACK ||--o{ ACTIVITY_PARTICIPANT : contains
  FAMILY_MEMBER ||--o{ ACTIVITY_PARTICIPANT : joins
  FAMILY_MEMBER ||--o{ TOWER_ACTIVITY : organizes
  TOWER_ACTIVITY ||--o{ SIGNAL_LEDGER : "created from"
  TOWER ||--o{ EPISODE_CANDIDATE : "may start"
  TOWER_ACTIVITY ||--o{ MEMBER_ACCRUAL : "pays (via source_key)"
  GAME_PROJECT ||--o{ SHOT_LOG : records
  TOWER_ACTIVITY ||--o| DISCORD_MESSAGE : "shown in"

  TOWER { uuid id PK
          uuid project_id FK
          text tower_code
          text map_point_uid "stable ref, snapshot kept" }
  TOWER_HOLDING { uuid id PK
                  uuid tower_id FK
                  smallint slot "1..3 unique per project while held"
                  text status "held|lost"
                  timestamptz since
                  timestamptz until }
  PROTECTION_PERIOD { uuid id PK
                      uuid tower_id FK
                      timestamptz started_at
                      timestamptz ends_at
                      int duration_minutes "project setting, default 300"
                      bool shot_observed
                      bool repair_kit_used
                      bool minigame_passed
                      text confirmed_by FK }
  TOWER_ACTIVITY { uuid id PK
                   text activity_type "capture|defense"
                   text status "draft..awaiting_result..completed|cancelled"
                   text result "defended|lost|captured|failed"
                   jsonb gather_point "x,y,title snapshot"
                   text organizer_id FK
                   text commander_id FK
                   timestamptz result_confirmed_at
                   text episode_key "H1, per-episode identity" }
  ACTIVITY_PARTICIPANT { uuid activity_id FK
                         text member_id FK
                         text response
                         int ready_in_minutes
                         uuid stack_id FK
                         text role "participant|commander"
                         text attendance "present|late|absent"
                         text attendance_confirmed_by FK }
  ACTIVITY_STACK { uuid id PK
                   uuid activity_id FK
                   text name }
  SIGNAL_LEDGER { text message_id PK
                  int tower_number
                  text outcome }
  EPISODE_CANDIDATE { uuid id PK
                      uuid tower_id FK
                      text signal_message_id UK
                      text status "pending|accepted|dismissed|expired" }
  SHOT_LOG { uuid id PK
             uuid project_id FK
             text family_label
             timestamptz shot_at
             text observed_by FK }
  MEMBER_ACCRUAL { uuid id PK
                   text source_key UK "tower:activity:member:component" }
  DISCORD_MESSAGE { text source_module "tower_defense"
                    text source_id "activity id or board:project" }
```

Існуючі таблиці, які еволюціонують, а не замінюються: `family_tower_defenses` стає таблицею активностей (історія, календар, нагороди, Discord-повідомлення зберігаються); `family_tower_defense_responses` і `..._attendance` обʼєднуються в учасників (з міграцією даних); `family_tower_cooldown_states` стає проєкцією останнього захисного періоду на час переходу.

## 3. Стани активності

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> scheduled
  scheduled --> gathering
  gathering --> active : командир призначений
  active --> awaiting_result : активність завершено
  awaiting_result --> completed : командир підтвердив результат і присутність
  draft --> cancelled
  scheduled --> cancelled
  gathering --> cancelled
  active --> cancelled
  completed --> [*]
  cancelled --> [*]
```

`awaiting_result` блокує: зарплату, зміну утримання, втрату чи «успішний захист». Нагадування командиру через N хвилин (Q-H).

## 4. Стан вишки (обчислюється)

```mermaid
stateDiagram-v2
  [*] --> vulnerable : захоплено
  vulnerable --> repair_pending : підтверджено успішний захист
  repair_pending --> protected : «КД накинуто» + чек-лист
  vulnerable --> protected : «КД накинуто» + чек-лист
  protected --> vulnerable : ends_at (5 год) минув
  vulnerable --> lost : підтверджено програну оборону
  repair_pending --> lost : підтверджено програну оборону
  protected --> lost : підтверджено програну оборону
  lost --> [*] : залишається в історії
```

«lost» знімає вишку з активного списку, історія лишається. «Успішний захист» **не** створює КД. Максимум три утримання (слоти 1–3).

## 5. Процедура ремонту та КД (ручні підтвердження)

```mermaid
sequenceDiagram
  participant O as Інша сім'я
  participant M as Учасник сім'ї
  participant H as Hub / Discord
  participant D as Домен (сервіс)
  O->>M: постріл у вишку (спостерігає гравець)
  M->>H: «Постріл зафіксовано» (час)
  H->>D: shot_observed_at (ручний запис)
  Note over M: ~2 хв очікування, ремонт ремкомплектом, мінігра
  M->>H: «КД накинуто» + чек-лист (постріл, комплект, мінігра)
  H->>D: confirm_protection(tower, checklist)
  D->>D: перевірка прав, атомарний claim, запис періоду (ends_at = now + 5 год)
  D-->>H: стан «захищено до HH:MM»
  D-->>H: оновити повідомлення Discord (без дубліката)
```

Система не імітує подій гри, які не бачить; постріл і ремонт підтверджуються вручну.

**Три різні поняття (не змішувати):** (1) володіння вишкою (утримання, слоти 1–3); (2) захисний КД конкретної вишки (5 годин після підтвердженого ремонту); (3) КД сім'ї на постріл по вишках. Пункт (3): 10 хвилин діють на **всю сім'ю, що стріляє, і на всі вишки сервера Quant**, незалежно від власника. У процедурі ремонту стріляє гравець **іншої** сім'ї; наші ремонтники цього обмеження через ремонт **не** отримують. Для нашої сім'ї обмеження діє, лише коли стріляє вона сама (наприклад, при захопленні). Дії інших сімей система не відстежує (їхні вікна незалежні, даних немає). Це збережено як ігрове правило, а не механізм примусу.

## 6. Захоплення та оборона: потік

```mermaid
sequenceDiagram
  participant Org as Організатор
  participant Map as Сімейна карта
  participant P as Учасники
  participant C as Командир
  participant S as Сервіс
  Org->>Map: вибрати місце збору і цільову вишку
  Org->>S: створити активність (capture|defense), призначити командира
  P->>S: підтвердити участь + готовність (зараз/5/15/30/60/інше)
  C->>S: почати (gathering → active)
  C->>S: завершити → awaiting_result
  C->>S: галочки присутності + результат
  S->>S: completed, оновити утримання, ідемпотентні нарахування (якщо ставки затверджені)
```

## 7. Discord і сімейна карта

- Одне повідомлення на активність (`source_module = tower_defense`, `source_id = id`) і одне «табло» проєкту (`board:quant`); оновлення за `payload_hash`.
- Кнопки: готовність, «КД накинуто», підтвердження результату (лише командир або менеджер). Присутність галочками: у Hub.
- Нагадування лише ролям: кінець КД, відповідальні за ремонт, непідтверджений результат; обмеження частоти.
- Голосовий бот: окремий пізніший change, прапор вимкнено, лише дозволені зайняті канали, без реальних підключень до погодження.
- Карта зберігається як спільний JSON (`points[]`): `id` точки нестабільний (клієнтський, за замовчуванням індекс масиву), тому **посилань на індекс немає**. **Ціль** активності посилається на вишку за `tower_id`; у вишки вже є власні `map_metadata` (`x`, `y`, `zone`, `backendMapId`), тож «карта вишок» живиться з рядків вишок (вишки, створені Discord-синхронізацією, мають порожні `map_metadata`: менеджер один раз ставить їх на карті). **Місце збору** зберігається знімком (x, y, назва) і необовʼязковим стабільним `uid`, який карта присвоює на сервері й зберігає при збереженні (поле JSON, без міграції; фронтенд має його повертати). Стандартні маркери карти (1926) шару вишок не містять.

## 8. Зарплата (модель, ставки не затверджені)

- Ставки: `family_salary_rules` (`basis = activity_metric`), створюються **неактивними з сумою 0**: учасник/командир захоплення; учасник/командир успішної оборони; учасник/командир програної оборони (більше нуля, менше за успішну).
- Нарахування лише після `completed` + підтверджена присутність; `source_key = tower:<activity>:<member>:<component>` унікальний, дублів немає; транзакція з advisory lock на активність; знімок ставки в `metadata`.
- Квант і NJ ізольовані за `project_id`. Виплати: лише існуючий фінансовий контроль, Discord нічого не виплачує.
- Блокування: поки ставки не затверджені, нарахування не створюються, активність позначається «очікує затверджених ставок».

## 9. Фази

0. `fix-tower-episodes-and-kd` (H1, M1). 1. Активності, `awaiting_result`, учасники, стеки. 2. Утримання і захисні періоди, лог пострілів. 3. Ставки та нарахування. 4. Discord-табло і кнопки. 5. Стабільні точки карти, вибір на карті. 6. Голосовий бот. 7. Гайд новачка. Кожна фаза окремий OpenSpec change, адитивні міграції, перевірка на тимчасовій PostgreSQL, реальний Playwright.

## 9a. Відповіді на активність і видимість для командира

Відповіді: `now`, `in_5`, `in_15`, `in_30`, `in_60`, `custom_time`, `not_coming` + необовʼязковий коментар. «Буду» ≠ присутність (її підтверджує лише командир галочкою). Командир бачить лічильники: готові зараз, прийдуть пізніше (з очікуваним часом), запізнюються (час минув, а «прибув» не відмічено), не будуть, очікується всього. Результат ще не підтверджено: статус `awaiting_result`, зарплата не фіналізується, власність не змінюється, новий КД не стартує, відповідальний отримує нагадування (спершу командир, потім менеджер).

## 9b. Внесення КД з Hub і Discord та конфлікти

Змінений вимогою власника: будь-який уповноважений учасник вказує час завершення КД у Hub або через Discord-бота; обидва шляхи пишуть в одну службу й одну БД. Повна специфікація: `openspec/changes/tower-kd-entry-and-conflicts`.

```mermaid
sequenceDiagram
  participant U as Уповноважений учасник
  participant H as Hub
  participant B as Discord-бот
  participant S as KD-служба (одна)
  participant DB as PostgreSQL
  U->>H: форма «час завершення КД»
  U->>B: кнопка «КД накинуто» або модальне вікно HH:MM
  H->>S: запис (expectedVersion)
  B->>S: запис (interaction id як ключ ідемпотентності)
  S->>DB: lock на вишку, читання поточного КД
  alt різниця <= допуск
    S->>DB: duplicate (нового поточного немає)
  else різниця > допуск
    S->>DB: conflicting (підтверджений не змінюється)
    S-->>H: попередження про розбіжність
    S-->>B: попередження відповідальним (роль)
  else немає поточного
    S->>DB: confirmed (поточний)
  end
```

Стани запису: `confirmed`, `observed` (картка Tower Guard, ніколи не перезаписує підтверджене), `conflicting`, `superseded`, `duplicate`, `rejected`. Допуск налаштовується (початкова величина не затверджена; до затвердження дублікат лише за ідентичним часом). Особа визначається лише через верифіковану прив'язку Discord-акаунта. Час вказується в зоні проєкту (`Europe/Kyiv`) з відлунням результату автору; `HH:MM` розв'язується до найближчого моменту в межах ±12 год. Новий запис часу без доказу ремонту **не** створює новий захисний період. Швидке виправлення власного запису у вікні (налаштовується) зберігає історію; для вже опублікованого КД показується повідомлення про виправлення.

Приклад попередження: «⚠️ Вишка №2: час КД відрізняється. На сайті — 18:00, у Discord — 18:15. Перевірте правильний час».

```mermaid
erDiagram
  TOWER ||--o{ KD_ENTRY : "claims about"
  KD_ENTRY ||--o{ KD_RESOLUTION : "resolved by"
  KD_ENTRY { uuid id PK
             uuid tower_id FK
             timestamptz ends_at
             timestamptz repaired_at "nullable, evidence of repair"
             timestamptz entered_at
             text author_member_id FK
             text author_discord_user_id
             text source "hub|discord_button|discord_modal|discord_command|tower_guard_card"
             text status "confirmed|observed|conflicting|superseded|duplicate|rejected"
             text idempotency_key UK }
  KD_RESOLUTION { uuid id PK
                  text decision "accept_a|accept_b|set_time|dismiss_duplicate"
                  text decided_by FK
                  timestamptz decided_at
                  text note }
```

## 9c. Нагадування

Налаштовувані зміщення перед кінцем КД (приклад власника: 10, 8, 5 хвилин), «КД закінчився», відповідальні за ремонт, непідтверджений результат, невирішена розбіжність. Тільки ролі, без `@everyone`/`@here`, обмеження частоти. Голосовий обхід зайнятих каналів: окремий пізніший change (`plan-tower-voice-announcements`), вимкнений, без реальних підключень.

## 10. Ризики

Невідомі повідомлення бота (відкрите питання Q1–Q3 у H1); ставки не затверджені; нестабільні id точок карти; перетин із B2 щодо прав; обсяг. Мітигації описані в `openspec/changes/redesign-quant-tower-system/design.md`.
