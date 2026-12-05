# План безпечної інтеграції B1 і наступних кроків

Статус: **план; нічого не виконано.** Діють обмеження: NO MERGE, NO PUSH, NO COMMIT, NO DEPLOY до окремого погодження кожної операції, що змінює Git або продуктовий код. Підготовлено 2026-12-05.

## 0. Вихідний стан (перевірено 2026-12-05)

| Що | Значення |
|---|---|
| PR #2 | open, не draft, `mergeable_state: clean`, HEAD `da67a99444314d6dd14487038c1a1f1f18358aa7`, 7 комітів, 136 файлів |
| GitHub Actions run `47526275233` | Backend success (465 passed, 0 skipped), Chrome Hub success, Real backend browser E2E success (21 passed) |
| `main` | `191a441dbb995492c5bc480149f13598993e5d4f`, відставання гілки 0 |
| Branch protection `main` | немає (404); права цього облікового запису: не адмін |
| Метод merge у репозиторії | merge commit дозволений |
| Незакомічено локально | 43 записи: 13 змінених (документи й OpenSpec) + 30 нових; змін коду, CI чи міграцій **0** |
| Резервна копія | `%TEMP%\dh-docs-backup-20261205-164216` (копія файлів, `tracked-changes.patch`, `manifest-sha256.txt`; 0 розбіжностей хешів) |

## 1. Як безпечно зберегти локальні OpenSpec і документи

1. Резервна копія вже є (вище). Перед кожною небезпечною операцією з гілками зробити нову: копія `git ls-files -m -o --exclude-standard`, патч `git diff HEAD`, перелік SHA-256, перевірка збігу хешів.
2. **Перевірено без зміни Git:** `git merge-tree --write-tree origin/main HEAD` дає дерево `bcf36ceffe62ae531cf613833a2f2986d2404ce4`, яке **збігається** з деревом гілки (`HEAD^{tree}`). Отже після merge commit `main` матиме ті самі blob-и, що й гілка, а 13 змінених локальних файлів ляжуть на новий `main` без конфліктів. (Різниця з *поточним* `origin/main` для цих файлів очікувана: їх змінили коміти PR #2, до merge вона нерелевантна.)
3. Не використовувати `git stash`, `reset`, `checkout --` та `clean`. Перенесення робиться створенням нової гілки з незакомічених файлів (розд. 3).

## 2. Інтеграція PR #2 методом merge commit

Передумови (перевірити безпосередньо перед merge): HEAD PR = `da67a99…`; відставання від `main` 0; три check-runs success; на `main` немає нових комітів; **письмовий дозвіл власника**.

Виконання (після дозволу), будь-яким одним способом:
- GitHub UI: кнопка «Create a merge commit».
- API (захист від гонки через `sha`):
  `PUT /repos/DragonsHouse/Site_for_Our_Family/pulls/2/merge` з тілом `{"merge_method":"merge","sha":"da67a99444314d6dd14487038c1a1f1f18358aa7","commit_title":"Merge pull request #2 from DragonsHouse/security/safety-patch-b1"}`.

Після merge перевірити: `git fetch origin`; `git log --graph --oneline -12 origin/main` показує merge commit із двома батьками (`191a441` і `da67a99`); `git rev-parse 'origin/main^{tree}'` = `bcf36cef…`; CI на `main` (подія `push`) зелений. Відкат, якщо потрібен: **новий PR з `git revert -m 1 <merge-sha>`**, ніколи не reset/force.

Squash і rebase не рекомендовані: втрачається поділ на 7 логічних комітів (3 і 4 пов'язані).

## 3. Окремий docs-PR без втрати файлів

Після merge і перевірки (розд. 2):

```
git fetch origin
git switch -c docs/quant-planning-and-openspec origin/main    # 43 незакомічені файли переносяться; конфліктів немає (розд. 1, п. 2)
git status --short                                            # очікується ті самі 43 записи
```
Запасний варіант без зміни поточного каталогу: `git worktree add ..\Site_for_Our_Family-docs -b docs/quant-planning-and-openspec origin/main`, потім скопіювати файли з резервної копії та звірити `manifest-sha256.txt`.

Коміти (кожен перевіряється на стейджнутому вмісті перед створенням):
1. `docs(openspec): planning changes for tower episodes, KD entry, runtime health and test setup`: `openspec/changes/**` (нові й змінені), `verify-safety-patch-b1/tasks.md`.
2. `docs: Quant tower design, decisions, owner questions, guide outline, runbook, status`: `docs/**`.

Перевірки перед кожним комітом: `openspec validate` для всіх changes; скан секретів і абсолютних шляхів у `git diff --cached`; `git diff --name-only origin/main -- dragon-house-backend chrome_app .github` порожній (лише документи); кодування UTF-8 без BOM. CI на docs-PR запустить усі три jobs (~7 хв): це нормально; **не** додавати `paths-ignore` до workflow, поки перевірки обов'язкові (пропущений workflow блокує merge). Merge docs-PR так само merge commit.

## 4. Branch protection для `main`

Потребує прав адміністратора (поточний обліковий запис їх не має): робить власник у Settings → Branches або надає токен із правами адміністратора.

Рекомендовані параметри (classic protection, `PUT /repos/.../branches/main/protection`):
```json
{
  "required_status_checks": { "strict": true, "contexts": ["Backend", "Chrome Hub", "Real backend browser E2E"] },
  "enforce_admins": false,
  "required_pull_request_reviews": { "required_approving_review_count": 0, "dismiss_stale_reviews": true },
  "restrictions": null,
  "required_linear_history": false,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
```
Пояснення: PR обов'язковий; три перевірки обов'язкові й актуальні (`strict`); **0 схвалень**, бо єдиний власник не може схвалити власний PR (можна підняти до 1, коли з'явиться другий рецензент); force push і видалення заборонені; `enforce_admins=false` лишає аварійний обхід власнику. Імена перевірок: рівно як у check-runs (`Backend`, `Chrome Hub`, `Real backend browser E2E`); вони вже зʼявлялись у репозиторії, тож GitHub їх запропонує.

Додатково (Settings → Code security, репозиторій публічний): увімкнути **secret scanning і push protection**, Dependabot alerts; Settings → Actions → Workflow permissions: «Read repository contents»; автоматичне видалення head-гілок після merge; у workflow додати `permissions: contents: read` (окремий дрібний коміт у M2/M3 гілці або docs-PR за згодою).

Перевірка після увімкнення: спроба прямого push у `main` має бути відхилена; PR без зелених перевірок не зливається.

## 5. M2/M3 в окремій feature-гілці

Після розд. 2–4 і дозволу власника на реалізацію:
```
git fetch origin
git switch -c fix/runtime-shutdown-and-discord-health origin/main
```
Порядок: (1) коміт тестів, що падають (fake timers для watchdog; DiscordService з фейковим клієнтом; ШТАТНИЙ процес-харнес із утримуваним клієнтом БД на ізольованій PostgreSQL); (2) коміт реалізації `server.ts`, `discord-service.ts`, `env.ts` (`SHUTDOWN_TIMEOUT_MS`); (3) мутаційна перевірка (прибрати watchdog → перевірка має впасти); (4) повна верифікація на стейджнутому вмісті: typecheck, lint, повний набір PostgreSQL у режимі CI, frontend (змін немає); (5) push гілки, PR, зелений GitHub Actions, merge commit. Специфікація: `openspec/changes/harden-runtime-shutdown-and-discord-health`. Схеми й міграцій немає. Орієнтовно пів дня.

## 6. H1/M1 після перевірки джерела Tower Guard

Блок на вході: невідома семантика повідомлень бота (нове повідомлення чи редагування картки; що означає початок атаки). Правило власника: **доки семантику не доведено, нові епізоди з Discord потребують підтвердження менеджера.**

1. **Джерело даних (вибрати один шлях, власник вирішує):**
   - *Бажано:* власник вручну копіює 3–5 карток (атака почалась, виграна, програна, КД накинуто) як текст чи JSON embed, прибираючи імена й ID; я складаю анонімізовані фікстури.
   - *Лише з окремим письмовим дозволом:* одноразовий **read-only** запит історії каналу через REST (без підключення gateway, без запису, без відправки повідомлень), обмежений N повідомленнями, результат у локальний файл поза репозиторієм після очищення, токен ніколи не виводиться. Це живий доступ до Discord, тому без дозволу не виконується.
2. Парсер-тести на фікстурах; відповіді на Q1–Q3 у `fix-tower-episodes-and-kd`; оновлення дизайну; погодження власника.
3. Реалізація в окремій гілці `feat/tower-episodes-and-kd`: міграція 035 (нова), репозиторії PostgreSQL та in-memory, служба, тести з 16-пунктного плану; `auto_accept_episodes` лишається вимкненим і вмикається лише після запису рішення в `docs/DECISIONS.md`.
4. Далі окремо `tower-kd-entry-and-conflicts`.

## 7. Tower Guard sync у production залишається вимкненим

- `DISCORD_TOWER_SYNC_ENABLED=false` (і `DISCORD_ORCHESTRATION_ENABLED` за потреби) у production, доки H1 не впроваджено.
- **Помітка:** під час локального запуску стеку іншою сесією виявлено, що розробницький `dragon-house-backend/.env` має `DISCORD_ORCHESTRATION_ENABLED=true`, `DISCORD_TOWER_SYNC_ENABLED=true` і справжній токен бота; тоді backend запускали з перевизначеннями `false`. Звичайний `npm run dev` підключиться до живого Discord. Рекомендація власнику: до H1 виставити обидва прапори `false` у цьому `.env` (я `.env` не змінюю).
- Опційно (потребує дозволу): дрібний код-запобіжник «Tower sync не стартує без явного `TOWER_SYNC_EPISODE_MODEL_READY=true`», що за замовчуванням блокує sync незалежно від `.env`.
- Merge PR #2 нічого не деплоїть; деплою немає в цьому плані.

## 8. Послідовність і контрольні точки

| Крок | Хто | Зупинка для погодження |
|---|---|---|
| 1. Нова резервна копія | я | ні (не Git) |
| 2. Merge PR #2 (merge commit) | власник або я за письмовим дозволом | **так** |
| 3. Перевірка `main`, CI на `main` | я | ні (читання) |
| 4. Branch protection, secret scanning | власник (адмін) | **так** |
| 5. docs-PR (2 коміти) | я після дозволу на коміти й push | **так** |
| 6. M2/M3 гілка, PR, merge | я після дозволу | **так** |
| 7. Приклади Tower Guard → H1/M1 | власник → я | **так** |

Ризики: гонка нового коміту в `main` (мітигація: `sha` у merge-запиті, повторна перевірка); втрата незакомічених файлів (мітигація: резервна копія й перевірка merge-tree); CRLF/LF-попередження Git на Windows (інформаційні, не змінюють перевірений вміст).
