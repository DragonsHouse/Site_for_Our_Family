# Dragon House — Project Status

Останнє оновлення: 2026-12-05 (перевірено командами, не зі слів).

## Середовище (перевірено)
- Windows 11, PowerShell, Node v24.20.0, npm 11.19.0, Git 2.54.0.
- OpenSpec 2.3.0 (`@fission-ai/openspec`), ініціалізовано в корені репозиторію з інтеграціями `claude` та `openclaw`; `openspec doctor` = ok. Slash-команди Claude Code практично не перевірялись; CLI, створення й валідація специфікацій перевірені.
- OpenClaw 2026.11.2. Активна модель: `anthropic/claude-sonnet-5-5` (за замовчуванням, ctx 1000k, auth native через Claude CLI). Fallback: `openai/gpt-5.6-luna`. Окремого агента Dragon House не створювалось.
- Примітка: `openclaw models status` без `--plain` двічі завершився з кодом 1 без виводу; `--plain` і `models list` працюють.

## Git (перевірено)
- Гілка `security/safety-patch-b1`, HEAD `191a441dbb995492c5bc480149f13598993e5d4f`. **Нічого не закомічено й не запушено.**
- Робоче дерево: 34 змінені + 5 нових backend-файлів (3 вихідні B1 + 2 нові PG-тести) і 1 нове виправлення (`orchestration-repository.ts`, рядок `ON CONFLICT DO NOTHING`); `orchestration-repository.test.ts` і `async-router.test.ts` оновлені/доповнені.
- Нові untracked не-код: `openspec/`, `.claude/`, `.agents/`, `skills/`, `docs/`, `AGENTS.md`.

## Поточний OpenSpec Change: `verify-safety-patch-b1` — 46/47
- Єдине невиконане: **9.4** реальний запуск GitHub Actions (можливий лише після PR).
- Playwright real-backend (4.5): **21/21 passed**. Повний звіт, commit plan, PR description: `docs/audits/B1-final-review.md`.
- Інші change (планування): `document-tower-defense-discord-rules` 5/10, `harden-migration-runner-transactions` 1/7, `add-multi-project-core` 0/12.
- Другий PostgreSQL зупинено (власний PID), `%TEMP%\dh-pg16-e2e` збережено за рішенням власника; автозапуску немає.

## Блокери та рішення потрібні від власника
1. Фінальне рев'ю B1 і дозвіл на коміт (діє NO COMMIT).
2. Задача 4.5: дозвіл перебудувати розширення в окрему теку (поточний `.output` не вказує на ізольований backend).
3. Дозвіл змінити CI: PG-інтеграційні тести в CI не виконуються (F3).
4. Модель мультипроєктності (у схемі немає поняття ігрового проєкту).

## Безпековий ризик (потребує уваги)
- `src/config/env.ts` автозавантажує `.env` з реальним `DATABASE_URL` та токеном Discord; `chrome_app` E2E `global-setup` без `E2E_DATABASE_URL` робить `e2e:db:reset` на сервері з `.env`. Правила безпечного запуску — `AGENTS.md`, `docs/verification/`.

## Документи
`AGENTS.md`, `docs/PROJECT_VISION.md`, `docs/ARCHITECTURE.md`, `docs/MODULE_MATRIX.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`, `docs/RESEARCH.md`, `docs/audits/B1-verification-report.md`, `docs/verification/`.

## Автоматичне звітування
Не налаштовано. Робота йде лише всередині активної сесії; між сесіями я нічого не виконую. Контрольні точки — цей файл і `openspec list`.

## Наступні кроки
1. Рішення власника щодо B1 і пунктів вище.
2. Після погодження: коміт B1 у feature-гілку → PR, потім H1 (CI + безпека конфігів).
3. Дослідження для B2/B3 (лише специфікації, без реалізації).
4. Розслідування F8 (міграційний раннер) і F1/F2 як окремі OpenSpec changes.
