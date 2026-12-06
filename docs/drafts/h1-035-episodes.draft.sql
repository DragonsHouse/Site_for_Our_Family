-- SUPERSEDED 2026-12-06 for Dragon House's own activities by docs/drafts/p1-tower-activities-core.draft.sql (openspec/changes/add-tower-activities-core).
-- Kept only as a reference for the OPTIONAL Tower Guard observation adapter (signal ledger, candidates). Do not apply as the core.

-- DRAFT of migration 035 (H1/S2). NOT a migration: it lives in docs/drafts so the runner never applies it.
-- Approval needed before it is copied to dragon-house-backend/migrations/035_*.sql (see docs/runbooks/h1-m1-implementation-plan.md).
-- No BEGIN/COMMIT: the runner already wraps a migration in a transaction (see harden-migration-runner-transactions).
-- Additive except one step: the unique index on (external_source, external_id) is replaced by a weaker one that also
-- contains episode_key, so existing data can never violate it. Applied migrations 001-034 are not edited.
-- Every statement is idempotent (if not exists / where ... is null), so a re-run changes nothing.

-- 1. Episode identity. Legacy rows (the single row per tower created by the Discord import) get the key 'legacy'.
alter table family_tower_defenses add column if not exists episode_key text null;

update family_tower_defenses
   set episode_key = 'legacy'
 where external_source is not null
   and external_id is not null
   and episode_key is null;

-- 2. Many episodes per tower: unique per (source, tower identity, episode); at most one OPEN episode per tower.
drop index if exists idx_family_tower_defenses_external_identity;

create unique index if not exists idx_family_tower_defenses_external_episode
  on family_tower_defenses (external_source, external_id, episode_key)
  where external_source is not null and external_id is not null;

create unique index if not exists idx_family_tower_defenses_one_open_episode
  on family_tower_defenses (external_source, external_id)
  where external_source is not null and external_id is not null
    and status in ('draft', 'scheduled', 'gathering', 'active');

-- 3. Signal ledger: every processed Discord message is remembered, so a replay can never create or reopen anything.
create table if not exists family_tower_signal_ledger (
  message_id text primary key,
  tower_number integer not null check (tower_number > 0),
  channel_id text null,
  observed_state jsonb not null default '{}'::jsonb,
  outcome text not null
    check (outcome in ('applied', 'ignored_terminal', 'ignored_old', 'ignored_non_attack', 'candidate', 'created_episode')),
  episode_id uuid null references family_tower_defenses(id) on delete set null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_edit_at timestamptz null,
  check (jsonb_typeof(observed_state) = 'object')
);

create index if not exists idx_family_tower_signal_ledger_tower
  on family_tower_signal_ledger (tower_number, last_seen_at desc);

-- 4. Candidates: an ambiguous or unconfirmed attack waits for a manager instead of becoming a defense on its own.
create table if not exists family_tower_episode_candidates (
  id uuid primary key default gen_random_uuid(),
  tower_id uuid not null references family_towers(id) on delete cascade,
  signal_message_id text not null,
  detected_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'dismissed', 'expired')),
  evidence jsonb not null default '{}'::jsonb,
  episode_id uuid null references family_tower_defenses(id) on delete set null,
  decided_by_family_member_id text null references family_members(id) on delete set null,
  decided_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(evidence) = 'object'),
  check ((status = 'pending') = (decided_at is null))
);

create unique index if not exists idx_family_tower_episode_candidates_message
  on family_tower_episode_candidates (signal_message_id);

-- At most one pending candidate per tower: repeated cards do not pile up questions for the manager.
create unique index if not exists idx_family_tower_episode_candidates_one_pending
  on family_tower_episode_candidates (tower_id)
  where status = 'pending';

create index if not exists idx_family_tower_episode_candidates_status
  on family_tower_episode_candidates (status, detected_at desc);
