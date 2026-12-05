# Tasks

Evidence for every checked item: `docs/audits/B1-verification-report.md` (first pass) and `docs/audits/B1-final-review.md` (second pass). Nothing is committed (NO COMMIT / NO PUSH / NO MERGE / NO DEPLOY).

## 1. Safe baseline and environment

- [x] 1.1 B1 working tree intact on `security/safety-patch-b1`, HEAD `191a441dbb995492c5bc480149f13598993e5d4f`, nothing staged, no stash.
- [x] 1.2 Test DB access reviewed: `dotenv/config` autoloads the real `.env`; mitigated by `DOTENV_CONFIG_PATH` launcher (now also by a code guard, see 8.x).
- [x] 1.3 PostgreSQL 16.16 Windows x64 binaries from EDB; SHA-256 equals the published value; EnterpriseDB signatures Valid.
- [x] 1.4 Isolated cluster `127.0.0.1:57183`, database `dragon_house_e2e` marked disposable; identity verified before every reset.

## 2. Static and unit verification

- [x] 2.1 `npm run typecheck` exit 0.
- [x] 2.2 `npm run lint` exit 0 (after fixing a lint error introduced by the new CI script).
- [x] 2.3 Backend suite in CI mode on isolated PostgreSQL: 62 files, 463 tests, 0 skipped. Without a database: 415 passed, 48 skipped (expected, local mode).
- [x] 2.4 No route imports `Router` as a value; 21 route files use `createAsyncRouter()`.
- [x] 2.5 Five async-router edge-case tests; three mutations of the router are each caught.

## 3. PostgreSQL concurrency proofs

- [x] 3.1 Migrations applied (latest `034`), `db:verify` 432/432.
- [x] 3.2 Unique indexes on `idempotency_key` and on `interaction_id` confirmed.
- [x] 3.3 25 parallel claims on one key: one winner. Defect D1 found and fixed (`ON CONFLICT DO NOTHING`); 40/40 repeated runs pass.
- [x] 3.4 Retry of succeeded / in-flight / failed / orphaned actions returns the specified codes; handler never runs twice.
- [x] 3.5 Advisory lock proven (blocks while held, 12 overlapping reconciliations clean).
- [x] 3.6 Terminal states, older data, Hub edits, Hub cooldown and conservative stale close proven on PostgreSQL; seven guards mutation-checked. Mixed-offset timestamps not tested (all producers emit `toISOString()`); `timestamptz` hardening is a backlog item.

## 4. Real-backend end-to-end

- [x] 4.1 Real backend process: health live/ready, Discord disabled.
- [x] 4.2 Forced async-route failure: sanitized 500 in 37–52 ms, process alive, recovery.
- [x] 4.3 Unhandled rejection: exit code 1, one fatal log entry, no message or stack.
- [x] 4.4 Frontend error handling reviewed: compatible with `{error: ...}` bodies.
- [x] 4.5 **Real Playwright real-backend suite: 21 passed, 0 failed, 0 flaky, 0 skipped (3.7 min)** against the isolated PostgreSQL and an isolated extension build (`WXT_E2E_OUT_DIR`). `chrome_app/.output` verified byte-for-byte unchanged (16 459 files, same snapshot and manifest hash); backend and static ports closed afterwards.

## 5. Regression guard

- [x] 5.1 `git status` shows no change to Quant RP Helper files, Ember Gate files, `chrome_app/lib`, `chrome_app/entrypoints`, accounting and treasury sources (except the mechanical `createAsyncRouter` swap in `routes/family-accounting.ts`), or any applied migration.
- [x] 5.2 Frontend suites: 244 + 7 + 5 passed (Ember Gate test included). GAP: no dedicated Quant RP Helper tests exist (backlog F9).

## 6. Closeout of the first pass

- [x] 6.1 `openspec validate verify-safety-patch-b1` passes.
- [x] 6.2 First report written (`docs/audits/B1-verification-report.md`).
- [x] 6.3 First PostgreSQL instance stopped (own PID only). Temp directory intentionally kept per owner instruction.

## 7. Unresolved Discord actions (owner decision 5: F1/F2)

- [x] 7.1 An executed action is never recorded as `failed`: success recording retried 3 times, projection failure isolated; if still unrecorded the row stays `received` flagged `DISCORD_ACTION_OUTCOME_UNKNOWN`. Proven on PostgreSQL (2 tests).
- [x] 7.2 `received` older than 300 s is detected, flagged, answered with `DISCORD_ACTION_OUTCOME_UNKNOWN` and never re-run; fresh in-flight answers `DISCORD_ACTION_IN_PROGRESS`.
- [x] 7.3 Safe manual review without a schema change: `listUnresolvedActions`, `resolveUnresolvedAction` (only from `received`, resolver and note required, never executes) and the CLI `npm run discord:actions:review` (dry run by default, `--confirm` required). 6 CLI tests plus 3 PostgreSQL tests; live list against the isolated DB works.
- [x] 7.4 Both unique keys verified after `ON CONFLICT DO NOTHING`: same interaction under another key, same key under another interaction, 20 parallel claims sharing an interaction id. Four mutations of the new code are each caught.
- [x] 7.5 Conclusion recorded: the risks are removable with no migration (stored in `status`, `error_code`, `metadata`).

## 8. E2E safety (owner decision 3: F4/F5)

- [x] 8.1 Backend guard `evaluateE2eIsolation` / `assertConnectedE2eDatabase`: explicit `E2E_DATABASE_URL` equal to `DATABASE_URL`, loopback host, expected database name, actual server address and port, readable `data_directory` (and match with `E2E_EXPECTED_DATA_DIR`), database comment `dragon-house-disposable-e2e`, no non-disposable database on the server. 13 unit tests, 7 PostgreSQL tests.
- [x] 8.2 Proven live: reset allowed on the isolated cluster; refused without explicit URL; refused when a development-like database exists on the same server (and that database was dropped afterwards).
- [x] 8.3 `loadConfig` under `NODE_ENV=test` refuses a non-loopback `DATABASE_URL` or a name without `test`/`e2e` (protects against the development `.env`). 5 tests.
- [x] 8.4 Playwright `global-setup-real-backend.ts` no longer reads any `.env`; requires `E2E_DATABASE_URL`; passes a scrubbed environment (no `DISCORD_*`, `PG*`, inherited URLs) and a disabled dotenv path. 5 frontend tests.
- [x] 8.5 Local commands updated (`build:chrome:e2e`, `test:e2e-safety`, `PLAYWRIGHT_EXTENSION_DIR`, `PLAYWRIGHT_STATIC_PORT`) and documented in `docs/verification/README.md`.

## 9. GitHub CI (owner decision 2)

- [x] 9.1 CI sets `DRAGON_HOUSE_TEST_DATABASE_URL` (database name contains `test`) and `REQUIRE_POSTGRES_TESTS=true`; a guard test fails when PostgreSQL is not configured or not reachable.
- [x] 9.2 CI step `scripts/assert-no-skipped-tests.mjs` fails on any skipped/todo test or zero tests.
- [x] 9.3 Local simulation with the CI arguments: positive run 457/0 skipped at the time and 463/0 skipped in the final run; negative controls (no URL, unreachable server, skipped tests) all fail explicitly.
- [ ] 9.4 NOT VERIFIED: the real GitHub Actions run. It can only happen after a PR is opened, which is forbidden now. Risks to watch: `npm run test -- --poolOptions.forks.singleFork --reporter=...` argument pass-through on Linux, and the `ubuntu-latest` PostgreSQL service user.

## 10. F8 migration runner (owner decision 8)

- [x] 10.1 Experiment on an isolated scratch database: the warnings are harmless for the five existing files (009, 011, 020, 021, 022 have their own `BEGIN/COMMIT` and nothing after `COMMIT`); a future file that fails after its own `COMMIT` leaves a partial schema and no `schema_migrations` row. Applied migrations were not rewritten.
- [x] 10.2 Separate OpenSpec change `harden-migration-runner-transactions` (proposal, spec, design, tasks; validates). Not implemented; needs owner approval.

## 11. Planning documents (owner decisions 6 and tower clarification)

- [x] 11.1 `add-multi-project-core`: shared family core plus project data; classification of 51 tables (8 shared, 39 project-scoped, 4 undecided); expand/contract migration plan; 4 capability specs; 12 future tasks; no implementation.
- [x] 11.2 `document-tower-defense-discord-rules`: five capability specs with evidence levels, old → current differences, do-not-regress list, 14 owner questions; built from `docs/research/tower-defense-history-draft.md` after re-verifying its key claims against the code.
- [x] 11.3 `docs/ROADMAP.md`, `docs/DECISIONS.md`, `docs/PROJECT_STATUS.md` updated.

## 12. Closeout of the second pass

- [x] 12.1 `openspec validate` passes for all four changes.
- [x] 12.2 Final review report, commit plan and PR description: `docs/audits/B1-final-review.md`.
- [x] 12.3 Second PostgreSQL instance stopped (own PID only); temp directory kept.

## 13. Integration into local commits (owner decision, 2026-12-05)

- [x] 13.1 Dependency analysis between the five proposed commits: three files mix B1 and F1/F2 (`orchestration-repository.ts`, `orchestration-service.ts`, `orchestration-concurrency.pg.test.ts`), so B1-only variants were built for commit 1; the CI E2E job depends on the E2E guard, so their compatibility fix sits in commit 4 and commits 3-4 belong to the same PR.
- [x] 13.2 Five local commits, each verified from its own staged content before creation (typecheck, lint, PostgreSQL tests; frontend for commit 3): `4935f79`, `ed9455c`, `f67e349`, `ce48814`, `8179f52`. Secret and local-path scans of every staged diff: 0 findings. `main` unchanged, no reset, no amend, no push.
- [x] 13.3 Final verification on HEAD with the committed scripts: backend CI mode 62 files / 465 tests, 0 skipped; frontend lint 0, tsc 0, 256 tests; real-process harness 14/14 (on a seeded database); real Playwright 21/21; Quant, Ember Gate, Accounting/Treasury sources, applied migrations and the product code of `chrome_app` unchanged between `191a441` and HEAD; no Discord activity (`discord_integration_disabled` only).
- [x] 13.4 Owner question documents: `docs/decisions/tower-defense-questions.md` (13 + 1 technical) and `docs/decisions/multi-project-questions.md` (5).
- [x] 13.5 New findings recorded: F11 (migration checksum depends on line endings), F12 (PostgreSQL suites race on a fresh database when run in parallel), F13 (CI E2E job vs the new guard).
- [x] 13.6a Pushed `security/safety-patch-b1` and opened PR #2 (owner approved); HEAD `0de2a32`, 6 commits; not merged.
- [x] 13.6b First GitHub Actions run `47523680582` FAILED (fixed, see 13.6d): Backend failure (462 passed, 3 failed, 0 skipped), Chrome Hub success, Real backend browser E2E skipped. Cause: the 3 failing tests in `e2e-db-guard.pg.test.ts` assume a loopback server address, but the GitHub service container reports `172.18.0.2` and the tests do not pass `GITHUB_ACTIONS` to the guard (test defect, not a product-code defect). Minimal fix (tests only: a private address is accepted only when `GITHUB_ACTIONS=true`, and that variable is passed to the guard) approved by the owner and applied in a separate commit; locally 22/22 guard tests with and without `GITHUB_ACTIONS=true`, full suite 465 passed / 0 skipped. The result of the re-run on GitHub was not known when that commit was made.
- [x] 13.6c Owner approved the fix; commit `da67a99` pushed (plain push, no force) to `security/safety-patch-b1`.
- [x] 13.6d **GitHub Actions run `47526275233` on PR head `da67a99`: SUCCESS.** Backend success (62 files, 465 passed, 0 failed, 0 skipped; `assert-no-skipped-tests` OK; build, `db:migrate`, `db:verify` 0 failed checks, `db:migrate:status` success); Chrome Hub success; Real backend browser E2E success and actually executed (21 passed in 3.1 min, nothing skipped). The E2E guard passed three times on the CI PostgreSQL (`database=dragon_house_e2e server=172.18.0.2:5432 dataDirectory=/var/lib/postgresql/data`); `E2E_DATABASE_URL` was passed explicitly and the "mark disposable" `psql` step ran. `DRAGON_HOUSE_TEST_DATABASE_URL` (dragon_house_test) and `REQUIRE_POSTGRES_TESTS=true` were active; Discord flags were `false` and no Discord credential appears in the logs.
- [x] 13.7a Final review report delivered (READY WITH CONDITIONS); owner approved the technical direction but has **not** authorised the merge.
- [x] 13.7b Safe integration plan prepared: `docs/runbooks/b1-integration-plan.md` (preserving local OpenSpec/docs, merge commit, docs-PR, branch protection, M2/M3 branch, H1/M1 gating). Not executed.
- [ ] 13.7 Owner authorises the merge of PR #2 (merge commit); until then nothing is merged, pushed or committed.
- [ ] 13.8 Not verified on GitHub: Node version printed in the log was not checked separately (workflow pins 22); live Discord behaviour (never exercised by design).

## Workflow follow-up

- Owner approves the commit plan; commits go to feature branches via PR only. Then run real GitHub Actions (9.4) and archive this change with `openspec archive verify-safety-patch-b1`.
