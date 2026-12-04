# Dragon House — Project Status

Останнє оновлення: 2026-12-05 (усе перевірено командами; непідтверджене позначено окремо).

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

**Не перевірено:** реальний GitHub Actions (потребує push): `psql` на runner, адреса контейнера в guard-і, передача аргументів `npm run test --` на Linux. Не заявляється, що CI пройшов.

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
