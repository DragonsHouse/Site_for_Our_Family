# M2/M3: точний scope і тестовий план (до реалізації)

Статус: **реалізовано** (власник погодив 2026-12-05) у гілці `fix/runtime-shutdown-and-discord-health`; нижче початковий план. Відхилення від плану: `registerDatabaseShutdown` перейменовано на `createDatabaseCloser` (функція більше нічого не реєструє); крок shutdown, що перевищив ліміт, не змінює код виходу (лише спрацювання сторожа дає 1); фатальні обробники `uncaughtException`/`unhandledRejection` тепер через `process.on`, щоб повторна помилка під час shutdown не обривала його. OpenSpec: `openspec/changes/harden-runtime-shutdown-and-discord-health`. Основа: `main` після PR #2.

## 1. Що саме виправляємо (перевірено читанням коду)

| ID | Факт у коді | Наслідок |
| --- | --- | --- |
| M2 | `server.ts` `shutdown()` послідовно чекає `discordService.disconnect()`, `server.close()` (10 с) і `pgPool.end()` без загального ліміту; `terminateAfterFatalFailure` викликає `process.exit(1)` лише в `.finally` після завершення `shutdown` | Якщо `pgPool.end()` чекає зайняте з'єднання або Discord не відключається, процес після фатальної помилки не виходить і висить |
| M2b (нове, не було в оригінальному review) | `db/pool.ts` `registerDatabaseShutdown` сам вішає `SIGINT`/`SIGTERM`, робить `pool.end()` і `process.exit(0)`; `server.ts` вішає власні `SIGINT`/`SIGTERM` | Два обробники виконуються одночасно: процес може завершитись із кодом 0 раніше, ніж Discord відключиться й HTTP-сервер закриє з'єднання; другий `pool.end()` дає попередження «Called end on pool more than once» |
| M3 | `discord-service.ts` обробляє `ClientReady`, `ShardDisconnect`, `ShardReconnecting`, `ShardReady`, `Error`, але не `Events.ShardResume` (існує в discord.js 14.27.0) | Після відновлення сесії без повного identify статус лишається `connecting`, `isConnected` = false, health показує розрив при робочому з'єднанні |
| L (дрібне) | `disconnect()` викликає `client.destroy()` лише якщо `client.isReady()` | Клієнт, що ще підключається, не знищується; у межах цієї зміни лише тест і документування, зміна поведінки — якщо власник погодить |

## 2. Точний scope реалізації (мінімальний)

Файли продукту:
1. `dragon-house-backend/src/runtime/shutdown.ts` (новий): `createShutdownController({ steps, timeoutMs, stepTimeoutMs, exit, logger, setTimeoutFn })`. Одноразовий; перший виклик запускає сторожовий таймер **до** будь-якого `await`, кожен крок обгорнуто в `Promise.race` із власним лімітом і логом `shutdown_step_timed_out { step }`; код виходу: фатальна помилка → 1, сигнал, завершений вчасно → 0, спрацював таймер → 1. Нормальне завершення очищає таймер.
2. `dragon-house-backend/src/server.ts`: замінити вбудовану `shutdown()`/`terminateAfterFatalFailure` викликами контролера; один набір обробників `SIGINT`/`SIGTERM`/`uncaughtException`/`unhandledRejection`.
3. `dragon-house-backend/src/db/pool.ts`: `registerDatabaseShutdown` більше не вішає сигнали й не викликає `process.exit`; повертає функцію `close()` для контролера (єдина точка виклику — `server.ts:30`).
4. `dragon-house-backend/src/config/env.ts`: `SHUTDOWN_TIMEOUT_MS` (за замовчуванням 15 000, межі 1 000..60 000), `SHUTDOWN_STEP_TIMEOUT_MS` (за замовчуванням 5 000, межі 500..30 000). `.env.example` — два рядки.
5. `dragon-house-backend/src/discord/discord-service.ts`: обробник `Events.ShardResume` (статус `connected`, збереження `lastConnectedAt`, очистка `lastError`, лог `discord_gateway_resumed`); `isConnected` = збережений статус `connected` **або** `client.isReady()`, але явне `error` після `ShardDisconnect` має пріоритет.

Не входить: зміни схеми БД, міграції, Tower Guard / H1 / M1, Discord-мутації, CI, фронтенд, деплой.

## 3. Тестовий план

Юніт-тести (vitest, fake timers, без Discord і без БД):
- `shutdown.test.ts`: повільний крок `pool.end` → вихід 1 у момент сторожа, лог `shutdown_step_timed_out`; швидке завершення → `exit(0)` для сигналу і відсутність примусового виходу; фатальна помилка → 1; повторний виклик і повторний сигнал не запускають другий shutdown; крок, що кидає виняток, не блокує наступні; таймер очищається після успіху; затискання `SHUTDOWN_TIMEOUT_MS`/`SHUTDOWN_STEP_TIMEOUT_MS`.
- `pool-shutdown.test.ts`: `registerDatabaseShutdown` не реєструє `SIGINT`/`SIGTERM` (регресія M2b), повернений `close()` ідемпотентний, повторний `end()` не кидає.
- `discord-service.test.ts` (дописати, фейковий EventEmitter-клієнт): ready → disconnect → reconnecting → resume ⇒ `connected`; disconnect без resume ⇒ не `connected`; resume без попереднього ready ⇒ `connected`; `lastConnectedAt` не перезаписується resume; `isReady()` true, але був `ShardDisconnect` ⇒ `error` (негативний тест).
- Мутаційні перевірки (кожен захист ламаємо й тест має впасти): прибрати сторожа; прибрати `Promise.race` у кроку; повернути сигнали в `pool.ts`; прибрати обробник `ShardResume`.

Інтеграція на ізольованій PostgreSQL 16 (кластер `dh-pg16-e2e`, лише 127.0.0.1, тільки через guard `run-safe.ps1`):
1. Запустити backend як окремий процес (`NODE_ENV=test`, E2E-режим, Discord вимкнено).
2. Утримати з'єднання (`pg_advisory_lock` в окремій сесії + клієнт, що не повертається в пул).
3. Надіслати `SIGTERM` і окремо спровокувати `unhandledRejection`; перевірити код виходу (0 і 1), час виходу ≤ `SHUTDOWN_TIMEOUT_MS` + запас, рівно один `fatal_process_failure`, відсутність «Called end on pool more than once».
4. Мутація: вимкнути сторожа → перевірка має впасти по таймауту. На Windows `SIGTERM` емулюється через `process.kill` у harness; на Linux у CI виконується нативно (job Backend).
5. Повний backend-набір у режимі CI: `REQUIRE_POSTGRES_TESTS=true`, `--poolOptions.forks.singleFork`, 0 skipped; `npm run typecheck`, `npm run lint`; після push — GitHub Actions (Backend, Chrome Hub, Real backend browser E2E).

Критерії готовності: усі нові тести зелені, мутації ловляться, повний набір без пропусків, CI зелений, у diff лише перелічені файли.

## 4. Гілка і ризики

- Гілка `fix/runtime-shutdown-and-discord-health` від свіжого `origin/main`; один PR, два коміти (shutdown + M2b; Discord health). Merge окремо погоджується.
- Ризик: сторожовий таймер може обірвати легітимно довгий shutdown → 15 с, конфігурується, кожне спрацювання логується.
- Ризик: зміна сигнальних обробників чутлива до способу запуску (systemd, Docker). Поведінка «SIGTERM → код 0 після очищення» зберігається.
- Живий Discord у тестах не використовується; M3 перевіряється лише на фейковому клієнті.
