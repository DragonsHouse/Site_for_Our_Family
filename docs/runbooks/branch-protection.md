# Захист гілки `main`: коротка інструкція для власника репозиторію

Потрібні права **admin** на `DragonsHouse/Site_for_Our_Family`. Станом на 2026-12-05 захисту немає (запит `GET /branches/main/protection` повертає 404), а обліковий запис, яким працює розробка, не має admin-прав, тому налаштування робить власник. Код і `ci.yml` не змінюються.

## 1. Правила для `main` (Settings → Branches → Add branch ruleset або classic rule)

| Налаштування | Значення |
| --- | --- |
| Branch name pattern | `main` |
| Require a pull request before merging | увімкнено; approvals: 0 (єдиний власник) або 1, якщо є другий рецензент |
| Require status checks to pass | увімкнено; обов'язкові: **`Backend`**, **`Chrome Hub`**, **`Real backend browser E2E`** |
| Require branches to be up to date before merging | увімкнено |
| Require conversation resolution | увімкнено |
| Block force pushes | увімкнено |
| Restrict deletions | увімкнено (видалення `main` заборонене) |
| Do not allow bypassing the above settings | увімкнено, щоб правила діяли і для admin |
| Allow merge methods | merge commit (історія B1 збережена як 7 логічних комітів); squash за потреби |

Назви перевірок мають збігатися з `name:` job-ів у `.github/workflows/ci.yml`. Вони з'являються у списку обов'язкових лише після першого запуску (вони вже запускались).

Еквівалент через API (classic protection):

```json
{
  "required_status_checks": { "strict": true, "contexts": ["Backend", "Chrome Hub", "Real backend browser E2E"] },
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
```

`PUT /repos/DragonsHouse/Site_for_Our_Family/branches/main/protection`

## 2. Мінімальні права GitHub Actions

- Settings → Actions → General → Workflow permissions: **Read repository contents and packages permissions**; вимкнути «Allow GitHub Actions to create and approve pull requests».
- Settings → Actions → General → Fork pull request workflows: вимагати схвалення для сторонніх учасників.
- Пропозиція на майбутнє (окремий малий PR, потребує вашого дозволу, бо це зміна CI): додати в `ci.yml` верхньорівневий `permissions: { contents: read }`. Зараз блоку `permissions` немає, тому діють дефолтні права репозиторію (див. налаштування вище).

## 3. Захист від витоків (репозиторій публічний)

Settings → Code security:
- **Secret scanning** — увімкнути.
- **Push protection** — увімкнути (блокує push із токеном).
- **Dependabot alerts** і **security updates** — увімкнути.
- **Private vulnerability reporting** — увімкнути.

Для публічних репозиторіїв ці функції безкоштовні. Якщо якоїсь опції немає в інтерфейсі, її не обходять: фіксують у цьому файлі як недоступну.

## 4. Перевірка після налаштування

```text
GET /repos/DragonsHouse/Site_for_Our_Family/branches/main/protection   -> 200
```

Тестовий push напряму в `main` має бути відхилений; PR без зелених `Backend`, `Chrome Hub`, `Real backend browser E2E` не зливається.
