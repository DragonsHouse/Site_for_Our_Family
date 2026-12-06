# Dragon House — Project Status

Останнє оновлення: 2026-12-05 (усе перевірено командами; непідтверджене позначено окремо).

## Актуальний стан (2026-12-06, після merge PR #8)
- **P1 (ядро Tower Activities) специфіковано, v2 за рішеннями O1–O9** (`openspec/changes/add-tower-activities-core`, `docs/design/p1-tower-activities-core-spec.md`, `docs/runbooks/p1-implementation-plan.md`): чернетка SQL/відкату/preflight у `docs/drafts/p1-tower-activities-core.*`, перевірено на одноразових БД (82/82, мутантів 12/12). Живі активності обмежені одним на (вежа, тип); план/історія не обмежені; слот третьої вежі резервується при старті захоплення. **Міграція не застосована, продуктовий код не змінено, доступу до production БД немає (O8).**
- **Новий остаточний напрям (2026-12-06): єдине керування вишками Hub + наш Dragon House Bot**, без залежності від стороннього Tower Guard. Виконано лише проєктування: `docs/design/quant-unified-hub-discord-management.md` (impact analysis, архітектура, модель участі, картки/меню/лог, цикл життя, міграції, план P1-P12, тести), оновлено OpenSpec (`redesign-quant-tower-system` D13-D17 і нові специфікації, superseded-позначки в `fix-tower-episodes-and-kd`). **Нічого не закомічено й не запушено**, код і схему не змінено, міграції не застосовувались.
- **Рішення щодо 035:** не застосовувати як є. Перевірено: чинна схема приймає три відкриті Hub-оборони однієї вишки (потрібне обмеження «одна відкрита активність на вишку», P1); індекс 035 стосується лише рядків імпорту Tower Guard. Чернетка й відкат лишаються для необов'язкового адаптера.
- **`main` = `1d44b3560f2ad87846ce34cb4c3348ad6c0f8886`** (PR #7 docs `a6f0b51`, PR #8 безпечна частина H1 `1d44b35`). Картка Tower Guard тепер створює або змінює оборону лише тоді, коли сама каже, що захист впав; інформаційна картка не створює й не понижує оборону. Друга атака після завершеної оборони **досі** не дає нового епізоду (S2, міграція 035 не застосована).
- **S2:** чернетка міграції 035 і відкату в `docs/drafts/`, перевірена на тимчасовій БД (21/21); чекаємо картки Tower Guard (`docs/runbooks/tower-guard-cards-quick-start.md`) і окремого погодження.
- **`main` = `8c3f928937b496866b85011557ed61606b51fae9`.** Змерджено: PR #2 (B1), #3 (docs/OpenSpec), #4 (M2, M2b, M3), #5 (стабілізація PostgreSQL-тесту, `6d96080`), #6 (M1/S1, `8c3f928`) merge commit-ами після окремих дозволів. Деплою немає.
- **M1/S1 виконано:** статус КД обчислюється за фактичним часом, завершення КД не означає втрату вишки; нагадування не залежать від джерела КД (Hub чи Discord); застарілий Discord-сигнал не перезаписує Hub-запис; автоматичного нового КД немає. Без змін схеми БД.
- **Нагадування доходять до Discord лише коли працює автосинхронізація Tower Guard, яка вимкнена** (`DISCORD_TOWER_SYNC_ENABLED=false`); S1 її не вмикає й не додає окремого планувальника.
- **Тестова гонка PostgreSQL (`57P01`)** виправлена в PR #5 (тільки тести; механізм — гіпотеза, не відтворена локально); post-merge CI `main` після PR #5 і PR #6 зелений з першої спроби.
- **Наступний пріоритет — H1** (епізоди оборон, без вигаданих оборон, ручне підтвердження). План S2 і доказ дефектів у цьому docs-PR; міграція 035 не застосована; потрібні картки Tower Guard: `docs/runbooks/tower-guard-card-samples.md`.
- Затверджено: допуск КД 2 хв, попередження 2–10 хв, жорсткий конфлікт понад 10 хв; множники зарплати 1,5× / 100% / 70% / 0%; базова сума не визначена, нарахування не активні.
- Живий Discord і production БД не використовувались.

## Попередній стан (2026-12-05, після merge PR #2)
- **PR #2 змерджено** merge commit-ом `3c833fa3c60776e49a91169efdfeb89e2e47d06a` (батьки `191a441`, `da67a99`); усі 7 комітів B1 у `main`. Post-merge CI (run `47534355589`): Backend, Chrome Hub, Real backend browser E2E — success. Деплою немає.
- Цей docs-PR зберігає OpenSpec і документацію з розділів нижче; продуктовий код, CI і міграції в ньому не змінюються.
- Tower Guard sync залишається вимкненим у будь-якому середовищі до виправлення H1; реальні Discord-мутації не виконуються.
- Branch protection на `main` ще не налаштована (потрібні права admin): `docs/runbooks/branch-protection.md`.
- Розділи нижче — хронологічні записи; формулювання «merge не дозволено» в них стосуються моменту запису й втратили чинність.

## Оновлення (третя директива, 2026-12-05): безпечні наступні кроки
- **Локальний `.env` (git-ігнорований):** лише `DISCORD_ORCHESTRATION_ENABLED` і `DISCORD_TOWER_SYNC_ENABLED` змінено на `false`; решта рядків байт-в-байт без змін (звірено хешем), токен/облікові дані/продакшен не чіпались, вміст `.env` не друкувався. Перевірено кодом і конфіг-пробою (виводить лише boolean): `gatewayConnectAtStartup=false`, Tower Guard auto sync і member auto sync не запустяться, Discord-мутацій немає. Сам backend для цього не запускався.
- **Резервна копія:** повна перевірена копія 55 незакомічених файлів (дерево, patch, git status, SHA-256 маніфест, zip) у `%TEMP%\dh-docs-backup-full1-20261205-165335`; пізніші нові документи — у оновленій копії (див. нижче).
- **Pre-merge перевірка PR #2** (`docs/runbooks/pr2-pre-merge-checklist.md`, скрипт `docs/verification/pre-merge-check.ps1`, лише читання): 21 блокуюча перевірка — усі пройдені (HEAD `da67a99`, `main` = `191a441`, behind 0, mergeable clean, 3 checks success, 0 review-блоків, єдиний workflow `ci.yml` без деплою, секретів у diff немає). Технічно готово до merge; **merge ще не дозволено**. Advisory: branch protection відсутня (потрібен admin); Tower Guard sync у продакшені власник має підтвердити вимкненим.
- **Питання:** `docs/decisions/quant-blocking-questions-and-proposals.md` — лише блокуючі, з конкретними пропозиціями (допуск КД, права виправлення, відповідальні за ремонт, структура зарплат, приклади карток бота).
- Git без змін: HEAD `da67a99`, staged 0, нічого не закомічено/запушено.

## Оновлення (друга директива, 2026-12-05): Quant-first, КД з Hub/Discord, план інтеграції
- **Git і PR #2:** HEAD `da67a99`, CI зелений, `main` = `191a441`, merge **не дозволено**. Незакомічено 43 записи (13 змінених + 30 нових, лише документи й OpenSpec); змін коду, CI чи міграцій 0. Резервна копія: `%TEMP%\dh-docs-backup-20261205-164216`.
- **Перевірено без зміни Git:** `git merge-tree` дає дерево, яке збігається з деревом гілки; після merge commit локальні файли переносяться на новий `main` без конфліктів.
- **План інтеграції:** `docs/runbooks/b1-integration-plan.md` (збереження файлів, merge commit, docs-PR, branch protection, M2/M3, H1/M1).
- **Нові/оновлені changes:** `tower-kd-entry-and-conflicts` (нова обовʼязкова вимога), `plan-tower-voice-announcements` (майбутнє), оновлені `fix-tower-episodes-and-kd`, `redesign-quant-tower-system`, `add-multi-project-core` (відкладено), `verify-safety-patch-b1`.
- **Нові факти з коду:** у вежі вже є `map_metadata` (`x`, `y`, `zone`, `backendMapId`); у стандартних маркерах карти (1926) шару вишок немає; вежі, створені Discord-синхронізацією, мають порожні `map_metadata`; точки карти мають нестабільний `id`.
- **Увага (виконано в третій директиві):** розробницький `.env` мав `DISCORD_*_ENABLED=true` і справжній токен; прапори тепер `false`, токен не чіпався.
- **Quant-first:** мультипроєктність/NJ відкладені; не реалізовувати `project_id`.

## Поточний етап (2026-12-05): дослідження й проєктування після review PR #2
- PR #2: HEAD `da67a99`, CI зелений (run `47526275233`), не змерджений; review виявив H1, M1, M2, M3 (див. нижче). У робочому дереві **незакомічені** документи й OpenSpec; жодного коміту чи push після `da67a99`.
- **Створені/оновлені OpenSpec changes (лише проєкт):** `fix-tower-episodes-and-kd` (H1/M1), `redesign-quant-tower-system` (бачення вишок Quant), `harden-runtime-shutdown-and-discord-health` (M2/M3), `stabilize-postgres-test-setup` (F12), `add-multi-project-core` (оновлено під Quant + NJ), `harden-migration-runner-transactions` (додано план перевірок F8/F11).
- **Документи:** `docs/design/quant-tower-system.md`, `docs/design/multi-project-quant-nj.md`, `docs/guides/quant-towers-newbie-guide-outline.md`, `docs/decisions/quant-nj-open-questions.md`; оновлено DECISIONS, ROADMAP, MODULE_MATRIX, питання по мультипроєкту.
- **Продуктовий код не змінювався.** Нова додаткова перевірка: `Events.ShardResume` існує в discord.js 14.27.0 (M3), `normalizePoint` дає нестабільні id точок карти.
- **Далі:** відповіді власника (приклади повідомлень бота, ставки, M-1..M-7), дозвіл на реалізацію H1/M1 і M2/M3.

## Середовище
- Windows 11, PowerShell, Node v24.20.0, npm 11.19.0, Git 2.54.0. OpenSpec 2.3.0 (інтеграції `claude`, `openclaw`).
- OpenClaw 2026.11.2; модель `anthropic/claude-sonnet-5-5`.
- Тимчасова PostgreSQL 16.16 (EDB, SHA-256 звірено): `%TEMP%\dh-pg16-e2e`, порт 57183, лише 127.0.0.1. Тека **збережена** за рішенням власника; сервер запускається лише в тестовій сесії й зупиняється після неї; автозапуску немає.

## Git (перевірено)
- Гілка `security/safety-patch-b1`, база `191a441dbb995492c5bc480149f13598993e5d4f`, `main` = база (не змінювався).
- **Локальні коміти (5 + цей статусний), нічого не запушено:**

| SHA | Коміт |
|---|---|
| `4935f79` | fix(discord,tower,http): Safety Patch B1 reliability |
| `ed9455c` | feat(discord): unresolved actions, F1/F2 |
| `f67e349` | security(e2e): isolate destructive E2E commands |
| `ce48814` | ci: require PostgreSQL tests; E2E job compatible with the guard |
| `8179f52` | docs: OpenSpec, documentation, owner questions |

- Робоче дерево було чистим після всіх перевірок. NO PUSH / NO MERGE / NO DEPLOY.

## Результати перевірок на HEAD `8179f52`
| Перевірка | Результат |
|---|---|
| Backend typecheck / lint | 0 / 0 |
| Backend, CI-режим, PostgreSQL 16.16, `REQUIRE_POSTGRES_TESTS=true` | 62 файли, **465 passed, 0 skipped**, `assert-no-skipped-tests` OK |
| Frontend lint / tsc / тести | 0 / 0 / 244 + 7 + 5 = 256 passed |
| Процес-E2E (реальний backend, збій БД, fatal) | 14/14 (на засіяній БД) |
| **Playwright real-backend** | **21 passed, 0 failed, 0 flaky** (3,4 хв), ізольована збірка, `.output` не змінено |
| `openspec validate` | усі 4 change валідні |
| Секрети й локальні дані у 5 комітах | 0 знахідок (токени, ключі, URL з паролем, значення `.env`, абсолютні шляхи) |
| Quant RP Helper, Ember Gate, `chrome_app/lib` + `entrypoints`, Accounting/Treasury, застосовані міграції | **0 змінених файлів** між базою і HEAD (з `chrome_app` змінено 6 файлів інструментів E2E) |
| Реальний Discord | жодної активності: єдина подія `discord_integration_disabled`, токенів у тестовому конфігу немає |

## GitHub: поточний стан PR #2 (2026-12-05)
**Run `47526275233` на HEAD `da67a99444314d6dd14487038c1a1f1f18358aa7`: SUCCESS** — https://github.com/DragonsHouse/Site_for_Our_Family/actions/runs/47526275233

| Job | Результат |
|---|---|
| Backend | success: 62 файли, **465 passed, 0 failed, 0 skipped**; assert-no-skipped OK; build, `db:migrate`, `db:verify` (0 failed), `db:migrate:status` success |
| Chrome Hub | success |
| Real backend browser E2E | success, **реально виконано**: **21 passed** (3,1 хв), нічого skipped |

E2E guard пройшов на тестовій PostgreSQL у CI (`server=172.18.0.2:5432`, `dataDirectory=/var/lib/postgresql/data`); `E2E_DATABASE_URL` передано явно; крок «позначити БД одноразовою» виконано; Discord-прапори `false`, credentials у логах немає. PR #2: open, не draft, `mergeable_state: clean`, 7 комітів, 136 файлів. **Не змерджено.** Не перевірялось: версія Node у логу окремо (workflow задає 22), живий Discord.

Нижче — історія попереднього, невдалого run `47523680582` (HEAD `0de2a32`).

## GitHub: PR #2 і перший run (історія, 2026-12-05)
- Push `security/safety-patch-b1` виконано (звичайний, без force). PR #2: https://github.com/DragonsHouse/Site_for_Our_Family/pull/2, HEAD `0de2a32aa0d26fcdf953371f374d5419b55f6d76`, 6 комітів, 136 файлів, проти `main` = `191a441`. **Не змерджено.**
- Run CI `47523680582`: https://github.com/DragonsHouse/Site_for_Our_Family/actions/runs/47523680582 — **загалом FAILURE**.

| Job | Результат |
|---|---|
| Backend | **failure**: крок тестів, 462 passed / **3 failed** / 465, skipped 0; кроки після нього (assert-no-skipped, build, migrate, verify, status) пропущені |
| Chrome Hub | success (npm ci, wxt prepare, tsc, lint, build, тести) |
| Real backend browser E2E | **skipped** (залежить від Backend), тож **не перевірений** |

Підтверджено на GitHub (ubuntu, service-контейнер `postgres:16`): `DRAGON_HOUSE_TEST_DATABASE_URL` і `REQUIRE_POSTGRES_TESTS=true` діють; PG-набори виконались (claim 15, reconciliation 9, guard-PG 7, `postgres-required` 1) і тести підключаються до service-контейнера через `localhost:5432`; аргументи CLI (`--poolOptions.forks.singleFork --reporter=json --outputFile.json=...`) на Linux прийняті, JSON-звіт записано; typecheck і lint успішні.

**Причина падіння (встановлена за логом):** 3 тести `src/e2e/e2e-db-guard.pg.test.ts` мої. У GitHub service-контейнер сам повідомляє адресу `172.18.0.2`, а тести очікують loopback і не передають `GITHUB_ACTIONS` у guard. Сам guard працює правильно (код у коміті `ce48814` приймає приватну адресу лише при `GITHUB_ACTIONS=true`); помилка в тестах, а не в продуктовому коді. Це моя похибка: локально сервер завжди 127.0.0.1, а поведінку контейнера я лише припускав.

**Виправлення (погоджено власником, застосовано окремим комітом після `0de2a32`; локально: guard-набори 22/22 і без, і з `GITHUB_ACTIONS=true`, повний набір 465 passed / 0 skipped; результат на GitHub див. нижче або ще невідомий):** у `e2e-db-guard.pg.test.ts` (1) для адреси допускати приватну, коли `process.env.GITHUB_ACTIONS === 'true'`; (2) передавати `GITHUB_ACTIONS: process.env.GITHUB_ACTIONS` в `env` у двох місцях, де викликаються `evaluateE2eIsolation` та `assertConnectedE2eDatabase`. Продуктовий код і `ci.yml` не змінюються.

**Не перевірено на GitHub:** job `real_backend_e2e` (нова `E2E_DATABASE_URL`, крок позначення БД через `psql`, guard при `reset/setup` у контейнері, Playwright на Linux); крок `assert-no-skipped-tests`; Node 22 підтверджено лише конфігом workflow (версію в логу окремо не звіряв). **PR не готовий до merge.**

## OpenSpec
- `verify-safety-patch-b1`: виконано всі задачі, крім 9.4 (реальний Actions) та 13.6–13.7 (реальний Actions, погодження push/PR).
- Планувальні change (без реалізації): `document-tower-defense-discord-rules`, `harden-migration-runner-transactions` (F8), `add-multi-project-core`.

## Питання до власника
- Вишки: `docs/decisions/tower-defense-questions.md` (13 + 1 технічне, де «що зараз / рекомендація / альтернативи / що зміниться»).
- Мультипроєктність: `docs/decisions/multi-project-questions.md` (5).
- Інші: дозвіл на push і PR; підхід до F8; чи розбивати PR (рекомендація: один PR, коміти 3 і 4 разом).

## Нові знахідки цієї фази
F11 (checksum міграцій залежить від CRLF/LF), F12 (PG-набори гоняться на свіжій БД у паралельному режимі; CI обходить `singleFork`), F13 (CI-job `real_backend_e2e` ламався б від guard-а; виправлено в `ce48814`). Деталі: `docs/audits/B1-verification-report.md`.

## Наступний рекомендований етап
Після вашого погодження: push гілки й відкриття одного PR (запустить реальний GitHub Actions), тоді відповіді на питання по вишках і мультипроєктності, і лише потім B2 (безпечні запрошення, права, захист owner). F8 — окремий change за вашим дозволом.

## Автоматичне звітування
Не налаштовано; між сесіями я нічого не виконую.
