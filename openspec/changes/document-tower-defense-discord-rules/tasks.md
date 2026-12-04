# Tasks

Documentation change: no code, schema or bot behaviour is modified.

## 1. Reconstruction

- [x] 1.1 Research Git history, code, migrations, tests and docs (read-only) into `docs/research/tower-defense-history-draft.md`. Verified: file written, repository state unchanged (HEAD, branch, no staged files, no stash).
- [x] 1.2 Re-verify the draft's key claims against the source: 13 commit hashes exist with matching date and subject; `closeStale` rule, attendance rule, manager rule, 3-reminder limit, 7-day window, snapshot confidence and the PostgreSQL/in-memory reminder divergence match the code.

## 2. Specification

- [x] 2.1 Write the five capability specs with evidence levels; `openspec validate document-tower-defense-discord-rules` passes without warnings.
- [x] 2.2 Record the old → current differences, the do-not-regress list and the 14 open questions in design.md.
- [x] 2.3 Add the roadmap items R-T1 … R-T6 to `docs/ROADMAP.md` and the pending decisions to `docs/DECISIONS.md`.

## 3. Owner review (blocks any tower change)

- [ ] 3.1 Owner answers the 14 questions; answers are recorded in `docs/DECISIONS.md`.
- [ ] 3.2 Owner confirms or rejects every [I] requirement; confirmed ones are re-labelled [P].

## 4. Hardening (after approval, separate changes)

- [ ] 4.1 Characterization tests for each confirmed [I] rule (R-T2).
- [ ] 4.2 Align the PostgreSQL and in-memory reminder behaviour (R-T3).
- [ ] 4.3 Review the `PATCH` status path (R-T4).
