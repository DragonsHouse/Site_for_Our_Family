# PR #2 — фінальний pre-merge checklist

Перевірка зроблена 2026-12-05 скриптом `docs/verification/pre-merge-check.ps1` (лише читання: не змінює Git, GitHub чи файли). Повторити перед самим merge — стан GitHub може змінитися.

```powershell
powershell -NoProfile -File docs\verification\pre-merge-check.ps1
```

## Стан

| Пункт | Значення |
| --- | --- |
| PR | #2 `security: harden backend, Discord reliability and E2E isolation`, open, не draft |
| Head | `da67a99444314d6dd14487038c1a1f1f18358aa7` (локально = `origin/security/safety-patch-b1` = PR head) |
| Base / `main` | `191a441dbb995492c5bc480149f13598993e5d4f`, `main` не рухався, гілка позаду на 0, попереду на 7 комітів |
| GitHub | `mergeable=true`, `mergeable_state=clean`, 136 файлів, +9646 / −123 |
| CI (run 47526275233) | Backend ✅, Chrome Hub ✅, Real backend browser E2E ✅; інших check-runs немає |
| Review | 0 запитів змін, 0 нерозв'язаних тредів |
| Деплой | єдиний workflow `ci.yml`, без deploy/publish/ssh/pages; GitHub environments: 0 |
| Вміст PR | немає `.env`, логів, runtime-даних, build output; немає секретів та значень з локального `.env` |
| Не зачеплено | Quant RP Helper, Ember Gate, accounting, treasury, застосовані міграції |
| Код поза PR | 0 незакомічених змін у `dragon-house-backend`, `chrome_app`, `.github` |

Результат: 21 блокуюча перевірка — усі пройдені. Технічно PR готовий до merge.

## Не блокує merge, але потребує рішень

1. **Branch protection на `main` відсутня** (HTTP 404). Облікові дані без admin-прав. Рекомендація: увімкнути одразу після merge (JSON у `docs/runbooks/b1-integration-plan.md`): обов'язкові checks `Backend`, `Chrome Hub`, `Real backend browser E2E`, PR перед merge, без force-push.
2. **Tower Guard sync лишається вимкненим там, де H1 не виправлений.** Локально `DISCORD_ORCHESTRATION_ENABLED=false`, `DISCORD_TOWER_SYNC_ENABLED=false` (перевірено). У продакшені це неможливо перевірити з репозиторію — власник має підтвердити ці значення там, де працює backend.
3. **Живий Discord не перевірявся** ні в розробці, ні в перевірках: бот-токен, сервер і канали не використовувались. Шлях до Discord покритий тестами та PostgreSQL-перевірками, але не реальним з'єднанням.
4. Відомі залишки, що не входять у цей PR: H1 (одна проміжна строка на вежу), M1, M2 (немає тайм-ауту `pgPool.end()`), M3 (`ShardResume`), F8, F11, F12, L1–L5. Усі описані в OpenSpec.
5. Незакомічені 55 файлів документації/OpenSpec не входять у PR і merge їх не зачіпає; резервна копія є.

## Порядок merge (лише після окремого дозволу власника)

1. Повторно запустити скрипт: має бути `TECHNICALLY READY TO MERGE: True`.
2. Merge commit (не squash, не rebase — щоб зберегти 7 логічних комітів) із `sha`-охороною `da67a99444314d6dd14487038c1a1f1f18358aa7`.
3. Після merge: `git fetch`, перевірити, що `main` містить усі 7 комітів; CI на `main` зелений.
4. Увімкнути branch protection (потрібен admin).
5. Окремий docs-PR з документацією/OpenSpec у 2 комітах.
6. Деплою немає; він потребує окремого плану й дозволу.

## Відкат

Merge commit відкочується `git revert -m 1 <merge-sha>` новим PR; історію `main` не переписувати. Міграцій, що змінюють дані, у PR немає, тож відкат коду не потребує відкату бази.
