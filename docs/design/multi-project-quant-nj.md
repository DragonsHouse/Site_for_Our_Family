# Мультипроєктність Quant + NJ: ERD, міграція, UI

Статус: **проєкт, не реалізація; схему не змінено**. Напрям затверджено власником 2026-12-05; модель даних і права ще підлягають окремому погодженню. Деталі вимог: `openspec/changes/add-multi-project-core`.

## 1. Рішення (з вашого повідомлення)

- Один Dragon House, спільне ядро, **один Discord-сервер, два проєкти** (Quant, NJ).
- Перший вхід: учасник обирає Quant, NJ або обидва; змінити можна пізніше.
- Спільні: сімейний профіль, ранг, сімейний Discord-ранг. Окремі за проєктом: ігровий персонаж, ID, дата вступу в проєкт, квести, фінанси. Особистий кабінет має секції Quant і NJ.
- Бухгалтерія повністю ізольована; вишки лише в Quant. Мітка Quant/NJ у профілі чи нікнеймі: налаштовувана функція (за замовчуванням вимкнена).
- NJ-квестовий бот: дослідження лише після отримання коду/доступу та перевірки права використання.

## 2. ER-діаграма

```mermaid
erDiagram
  FAMILY_MEMBER ||--o{ PROJECT_PROFILE : "per project"
  GAME_PROJECT ||--o{ PROJECT_PROFILE : has
  GAME_PROJECT ||--o{ PROJECT_DISCORD_BINDING : "channels and roles"
  GAME_PROJECT ||--o{ QUEST : owns
  GAME_PROJECT ||--o{ ACCOUNTING_RECORD : owns
  GAME_PROJECT ||--o{ TOWER : "Quant only (feature)"
  GAME_PROJECT ||--o{ PROJECT_EVENT : owns
  FAMILY_MEMBER ||--o{ DISCORD_ACCOUNT_LINK : has

  FAMILY_MEMBER { text id PK
                  text family_role "shared"
                  int family_rank "shared"
                  text nickname }
  GAME_PROJECT { uuid id PK
                 text code UK "quant|nj"
                 text status "active|archived"
                 jsonb features "e.g. towers" }
  PROJECT_PROFILE { uuid project_id FK
                    text family_member_id FK
                    text character_name
                    text game_static_id "unique per project"
                    text game_rank
                    date joined_project_on
                    text status "active|left"
                    jsonb permissions_override }
  PROJECT_DISCORD_BINDING { uuid project_id FK
                            text kind "channel|role"
                            text discord_id "unique per kind in the guild"
                            text purpose }
  QUEST { uuid id PK
          uuid project_id FK }
  ACCOUNTING_RECORD { uuid id PK
                      uuid project_id FK "composite FK on money chains" }
  TOWER { uuid id PK
          uuid project_id FK }
  PROJECT_EVENT { uuid id PK
                  uuid project_id FK }
  DISCORD_ACCOUNT_LINK { text family_member_id FK
                         text discord_user_id UK "shared" }
```

Класифікація 51 доменної таблиці (8 спільних, 39 проєктних, 4 нерозв'язані) у `design.md` change `add-multi-project-core`. Грошові ланцюги отримують складені FK `(project_id, id)`, щоб запис проєкту A не міг посилатись на запис проєкту B на рівні БД.

## 3. Discord з одним сервером і двома проєктами

Порядок визначення проєкту: (1) сутність у кнопці/команді (квест, активність вишки); (2) канал (унікальна привʼязка канал→проєкт); (3) інакше відмова. Ролі й ранг сімейні; проєктні ролі (відповідальні за ремонт, квестові сповіщення) привʼязані до проєкту. Вишкові кнопки існують лише в Quant-каналах; учасник без Quant-профілю отримує відмову.

## 4. Міграційна стратегія (expand → migrate → contract)

1. **Expand.** Нові таблиці `game_projects`, `family_member_project_profiles`, `game_project_discord_bindings`; два проєкти `quant` і `nj`; nullable `project_id` + FK + індекс на 39 таблицях. Адитивні міграції, нові файли, застосовані не чіпати.
2. **Backfill.** Усі наявні рядки отримують початковий проєкт; профілі створюються з наявних учасників. Пакетами, ідемпотентно. **Питання M-1: якому проєкту належать поточні дані?**
3. **Dual-aware код.** Застосунок пише `project_id` і читає з ним, ще не вимагаючи його.
4. **Contract.** `NOT NULL`, складені FK, проєктні унікальні індекси; видалення глобальних унікальних, що конфліктують; перевірка `db:verify`.
5. **Онбординг.** Після backfill наявні учасники проходять вибір проєктів при наступному вході (за замовчуванням: проєкт-власник даних).
6. **Відкат:** до кроку 4 нові колонки ігноруються; після нього відновлення з резервної копії. Репетиція на копії даних, схожих на бойові, перед будь-якою міграцією на бойовій БД.

Перевірка кожного кроку: тимчасова PostgreSQL; кількість рядків не змінилась; нуль NULL `project_id` після backfill; тест, що NJ-звіт не містить Quant-записів; той самий тест для прав; Playwright на двох проєктах.

## 5. Архітектура UI

```mermaid
flowchart TD
  A[Вхід] --> B{Перший вхід?}
  B -- так --> C[Онбординг: Quant / NJ / обидва]
  B -- ні --> D[Hub]
  C --> D
  D --> E[Перемикач проєкту, завжди видимий]
  E --> F[Quant: вишки, квести, фінанси Quant]
  E --> G[NJ: квести, фінанси NJ]
  D --> H[Особистий кабінет]
  H --> H1[Сімейна секція: профіль, ранг]
  H --> H2[Секція Quant]
  H --> H3[Секція NJ]
```

- Маршрути `/p/<project>/...` (явний проєкт у URL: видно в логах, його не можна «забути»).
- Усі списки, баланси й календарі перезавантажуються при перемиканні; нічого з попереднього проєкту не лишається на екрані.
- Локальний стан (чернетки, фільтри) зберігається з префіксом проєкту. Quant RP Helper (IndexedDB) не змінюється.
- Навігація будується з `features` проєкту: «Вишки» тільки у Quant.
- Налаштування: показ мітки проєкту в профілі/нікнеймі (за замовчуванням вимкнено).

## 6. Інтеграція NJ-квестового бота

Не починається. Умови: отримано код або доступ; підтверджено право використання (ліцензія/згода власника бота); безпечна оцінка (читання коду, без запуску проти реальних систем); рішення, як її ізолювати від Quant. До цього нічого не встановлюється і не запускається.
