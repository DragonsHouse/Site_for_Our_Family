-- DRAFT of the P1 migration "Tower Activities core" (replaces the Tower Guard-driven draft 035 for Dragon House's own episodes).
-- NOT a migration: it lives in docs/drafts, so the runner never applies it. Moving it to dragon-house-backend/migrations/035_*.sql
-- needs the owner's separate approval (see openspec/changes/add-tower-activities-core).
--
-- What it does (all inside ONE transaction, the runner already wraps a migration; no BEGIN/COMMIT here):
--   1. Refuses to run (changes nothing) when existing data would violate the new rules; no automatic clean-up of data.
--   2. activity_type ('defense' | 'capture'), default 'defense' => every existing row becomes a defense, nothing is rewritten.
--   3. New status 'awaiting_result' and new results 'captured' | 'failed', tied to the activity type.
--   4. At most one OPEN activity per (tower, activity_type); unlimited completed/cancelled history; a capture and a defense of
--      the same tower are independent rows and never block each other.
--   5. An open activity always has result 'pending'; a completed one always has a final result. Therefore an
--      'awaiting_result' row can never be counted by payroll/achievement queries that look at results.
--   6. A completed or cancelled activity can no longer change status/result/type/tower or its confirmation (database-level
--      protection against a second confirmation and against reopening). completed_at/completed_by may be set once.
--   7. family_tower_holdings: at most three HELD towers, one slot per tower, history of released holdings is unlimited.
-- Applied migrations 001-034 are not edited. Re-running the draft is a no-op (it notices that it is already applied).

do $p1$
declare
  offenders text;
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = current_schema() and table_name = 'family_tower_defenses' and column_name = 'activity_type'
  ) then
    raise notice 'P1 tower activities core is already applied; nothing to do';
    return;
  end if;

  -- Guard 1: several open activities for one tower would make the new unique index impossible. Never auto-resolved.
  select string_agg(format('%s (%s open)', t.tower_code, c.n), ', ' order by c.n desc, t.tower_code)
    into offenders
    from (
      select tower_id, count(*) as n
        from family_tower_defenses
       where status in ('draft', 'scheduled', 'gathering', 'active')
       group by tower_id
      having count(*) > 1
    ) c
    join family_towers t on t.id = c.tower_id;
  if offenders is not null then
    raise exception 'P1 refused: several open activities exist for one tower: %. Run docs/drafts/p1-tower-activities-core.preflight.sql, then complete or cancel the extra ones in the Hub and retry.', left(offenders, 600);
  end if;

  -- Guard 2: rows that contradict the new consistency rules (open => pending; completed => final result).
  if exists (select 1 from family_tower_defenses where status in ('draft', 'scheduled', 'gathering', 'active') and result <> 'pending') then
    raise exception 'P1 refused: an open activity has a result other than pending; see docs/drafts/p1-tower-activities-core.preflight.sql';
  end if;
  if exists (select 1 from family_tower_defenses where status = 'completed' and result not in ('defended', 'lost')) then
    raise exception 'P1 refused: a completed activity has no final result; see docs/drafts/p1-tower-activities-core.preflight.sql';
  end if;

  -- 2. activity type (metadata-only for the default; existing rows become defenses)
  alter table family_tower_defenses add column activity_type text not null default 'defense';
  alter table family_tower_defenses
    add constraint family_tower_defenses_activity_type_check check (activity_type in ('capture', 'defense'));

  -- 3. statuses and results
  alter table family_tower_defenses drop constraint family_tower_defenses_status_check;
  alter table family_tower_defenses
    add constraint family_tower_defenses_status_check
    check (status in ('draft', 'scheduled', 'gathering', 'active', 'awaiting_result', 'completed', 'cancelled'));

  alter table family_tower_defenses drop constraint family_tower_defenses_result_check;
  alter table family_tower_defenses
    add constraint family_tower_defenses_result_check
    check (result in ('pending', 'defended', 'lost', 'captured', 'failed', 'cancelled'));

  alter table family_tower_defenses
    add constraint family_tower_defenses_type_result_check
    check (
      (activity_type = 'defense' and result in ('pending', 'defended', 'lost', 'cancelled'))
      or (activity_type = 'capture' and result in ('pending', 'captured', 'failed', 'cancelled'))
    );

  -- 5. consistency of open and completed rows
  alter table family_tower_defenses
    add constraint family_tower_defenses_open_result_pending_check
    check (status not in ('draft', 'scheduled', 'gathering', 'active', 'awaiting_result') or result = 'pending');
  alter table family_tower_defenses
    add constraint family_tower_defenses_completed_result_check
    check (status <> 'completed' or result in ('defended', 'lost', 'captured', 'failed'));

  -- 4. one open activity per tower and type; history is not limited
  create unique index idx_family_tower_defenses_one_open_per_tower_type
    on family_tower_defenses (tower_id, activity_type)
    where status in ('draft', 'scheduled', 'gathering', 'active', 'awaiting_result');

  -- 6. terminal rows are immutable in the fields that decide the outcome
  create function family_tower_defenses_guard_terminal() returns trigger
  language plpgsql
  as $fn$
  begin
    if old.status in ('completed', 'cancelled') and (
         new.status is distinct from old.status
      or new.result is distinct from old.result
      or new.activity_type is distinct from old.activity_type
      or new.tower_id is distinct from old.tower_id
      or (old.completed_at is not null and new.completed_at is distinct from old.completed_at)
      -- ON DELETE SET NULL of a deleted member is still allowed; a different confirmer is not
      or (old.completed_by_family_member_id is not null and new.completed_by_family_member_id is not null
          and new.completed_by_family_member_id is distinct from old.completed_by_family_member_id)
    ) then
      raise exception 'a completed or cancelled tower activity cannot change its status, result, type, tower or confirmation'
        using errcode = 'check_violation', constraint = 'family_tower_defenses_terminal_immutable';
    end if;
    return new;
  end
  $fn$;

  create trigger family_tower_defenses_terminal_immutable
    before update on family_tower_defenses
    for each row execute function family_tower_defenses_guard_terminal();

  -- 7. holdings: at most three held towers, one slot per tower, unlimited released history
  create table family_tower_holdings (
    id uuid primary key default gen_random_uuid(),
    tower_id uuid not null references family_towers(id) on delete restrict,
    slot smallint not null check (slot between 1 and 3),
    status text not null default 'held' check (status in ('held', 'released')),
    acquired_at timestamptz not null default now(),
    acquired_by_activity_id uuid null references family_tower_defenses(id) on delete set null,
    acquired_by_family_member_id text null references family_members(id) on delete set null,
    released_at timestamptz null,
    released_by_activity_id uuid null references family_tower_defenses(id) on delete set null,
    release_reason text null check (release_reason in ('lost_defense', 'manual_correction')),
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check ((status = 'held') = (released_at is null)),
    check (status = 'held' or release_reason is not null),
    check (released_at is null or released_at >= acquired_at),
    check (jsonb_typeof(metadata) = 'object')
  );

  create unique index idx_family_tower_holdings_one_held_per_slot
    on family_tower_holdings (slot) where status = 'held';
  create unique index idx_family_tower_holdings_one_held_per_tower
    on family_tower_holdings (tower_id) where status = 'held';
  create index idx_family_tower_holdings_tower_history
    on family_tower_holdings (tower_id, acquired_at desc);
end
$p1$;
