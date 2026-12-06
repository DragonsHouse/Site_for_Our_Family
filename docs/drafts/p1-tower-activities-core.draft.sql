-- DRAFT v2 of the P1 migration "Tower Activities core" (own Dragon House activities; replaces the Tower Guard-driven draft 035).
-- NOT a migration: it lives in docs/drafts, so the runner never applies it. Moving it to dragon-house-backend/migrations/035_*.sql
-- needs the owner's separate approval (see openspec/changes/add-tower-activities-core). Not applied anywhere.
--
-- Owner decisions of 2026-12-06 reflected here (O1-O9, docs/design/p1-tower-activities-core-spec.md):
--   * three tiers of activities:  draft / scheduled = planning, NEVER limited and NEVER blocking;
--                                 gathering / active / awaiting_result = "live" episode, at most ONE per (tower, type).
--   * a commander is required before an OWN activity becomes active (draft/scheduled/gathering may lack one).
--   * the three-tower limit counts RESERVED + HELD slots; a capture reserves its slot when it becomes active, so confirming a
--     successful capture can never fail for lack of a slot and the result is never left awaiting "settlement".
--   * "captured" requires a confirmed holding for that capture (deferred database check); a finished capture leaves no reservation.
--   * ownership strictness (capture only others' towers, defend only ours) is a setting, off until the initial holdings are entered.
--
-- ONE transaction (the runner already wraps a migration; no BEGIN/COMMIT here). It refuses to run, changing nothing, when existing
-- data would violate the new rules, and never cleans data automatically. Re-running is a no-op. Migrations 001-034 are not edited.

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

  -- Guard 1: several LIVE activities (gathering/active) for one tower make the new unique index impossible.
  select string_agg(format('%s (%s live)', t.tower_code, c.n), ', ' order by c.n desc, t.tower_code)
    into offenders
    from (
      select tower_id, count(*) as n
        from family_tower_defenses
       where status in ('gathering', 'active')
       group by tower_id
      having count(*) > 1
    ) c
    join family_towers t on t.id = c.tower_id;
  if offenders is not null then
    raise exception 'P1 refused: several live (gathering/active) activities exist for one tower: %. Run docs/drafts/p1-tower-activities-core.preflight.sql on a COPY, then complete or cancel the extra ones in the Hub and retry.', left(offenders, 600);
  end if;

  -- Guard 2: rows that contradict the new consistency rules (open => pending; completed => final result).
  if exists (select 1 from family_tower_defenses where status in ('draft', 'scheduled', 'gathering', 'active') and result <> 'pending') then
    raise exception 'P1 refused: an open activity has a result other than pending; see docs/drafts/p1-tower-activities-core.preflight.sql';
  end if;
  if exists (select 1 from family_tower_defenses where status = 'completed' and result not in ('defended', 'lost')) then
    raise exception 'P1 refused: a completed activity has no final result; see docs/drafts/p1-tower-activities-core.preflight.sql';
  end if;

  -- 1. activity type (the default is metadata-only; every existing row becomes a defense)
  alter table family_tower_defenses add column activity_type text not null default 'defense';
  alter table family_tower_defenses
    add constraint family_tower_defenses_activity_type_check check (activity_type in ('capture', 'defense'));

  -- 2. statuses and results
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

  -- 3. open => pending; completed => final result (so an awaiting_result row can never be counted by result-based queries)
  alter table family_tower_defenses
    add constraint family_tower_defenses_open_result_pending_check
    check (status not in ('draft', 'scheduled', 'gathering', 'active', 'awaiting_result') or result = 'pending');
  alter table family_tower_defenses
    add constraint family_tower_defenses_completed_result_check
    check (status <> 'completed' or result in ('defended', 'lost', 'captured', 'failed'));

  -- 4. ONE live episode per (tower, type). Drafts and scheduled activities are planning and are not limited;
  --    completed/cancelled history is not limited; an open capture and an open defense of one tower do not block each other.
  create unique index idx_family_tower_defenses_one_live_per_tower_type
    on family_tower_defenses (tower_id, activity_type)
    where status in ('gathering', 'active', 'awaiting_result');

  -- 5. completed/cancelled activities are immutable in the fields that decide the outcome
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

  -- 6. a commander is required before an OWN activity becomes active; observations of a third-party bot (external_source set)
  --    and unrelated edits of legacy rows are not affected (the trigger only fires on status/commander changes).
  create function family_tower_defenses_require_commander() returns trigger
  language plpgsql
  as $fn$
  begin
    if new.external_source is null
       and new.status in ('active', 'awaiting_result')
       and new.commander_family_member_id is null
       and (tg_op = 'INSERT' or old.status is distinct from new.status or old.commander_family_member_id is not null) then
      raise exception 'a commander is required before a tower activity becomes active'
        using errcode = 'check_violation', constraint = 'family_tower_defenses_commander_before_active';
    end if;
    return new;
  end
  $fn$;
  create trigger family_tower_defenses_commander_before_active
    before insert or update of status, commander_family_member_id on family_tower_defenses
    for each row execute function family_tower_defenses_require_commander();

  -- 7. holdings: slots 1-3, RESERVED (capture is active, result not yet confirmed) or HELD (confirmed), history is unlimited
  create table family_tower_holdings (
    id uuid primary key default gen_random_uuid(),
    tower_id uuid not null references family_towers(id) on delete restrict,
    slot smallint not null check (slot between 1 and 3),
    status text not null default 'held' check (status in ('reserved', 'held', 'released')),
    acquired_at timestamptz not null default now(),
    confirmed_at timestamptz null,
    acquired_by_activity_id uuid null references family_tower_defenses(id) on delete restrict,
    acquired_by_family_member_id text null references family_members(id) on delete set null,
    released_at timestamptz null,
    released_by_activity_id uuid null references family_tower_defenses(id) on delete set null,
    release_reason text null check (release_reason in ('lost_defense', 'capture_failed', 'capture_cancelled', 'manual_correction')),
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check ((status = 'released') = (released_at is not null)),
    check (status <> 'released' or release_reason is not null),
    check (status <> 'reserved' or (confirmed_at is null and acquired_by_activity_id is not null)),
    check (status <> 'held' or confirmed_at is not null),
    check (released_at is null or released_at >= acquired_at),
    check (acquired_by_activity_id is not null or acquired_by_family_member_id is not null),
    check (jsonb_typeof(metadata) = 'object')
  );

  create unique index idx_family_tower_holdings_one_active_per_slot
    on family_tower_holdings (slot) where status in ('reserved', 'held');
  create unique index idx_family_tower_holdings_one_active_per_tower
    on family_tower_holdings (tower_id) where status in ('reserved', 'held');
  create index idx_family_tower_holdings_tower_history
    on family_tower_holdings (tower_id, acquired_at desc);
  create index idx_family_tower_holdings_activity
    on family_tower_holdings (acquired_by_activity_id) where acquired_by_activity_id is not null;

  -- 8. consistency of a capture with its holding, checked at COMMIT (the service updates both in one transaction):
  --    captured => a confirmed holding exists for it; a finished capture leaves no reservation behind.
  create function family_tower_defenses_check_capture_holding() returns trigger
  language plpgsql
  as $fn$
  begin
    if new.activity_type = 'capture' and new.status = 'completed' and new.result = 'captured'
       and not exists (
         select 1 from family_tower_holdings h where h.acquired_by_activity_id = new.id and h.confirmed_at is not null
       ) then
      raise exception 'a captured result requires a confirmed holding for this capture'
        using errcode = 'check_violation', constraint = 'family_tower_defenses_captured_requires_holding';
    end if;
    if new.activity_type = 'capture' and new.status in ('completed', 'cancelled')
       and exists (
         select 1 from family_tower_holdings h where h.acquired_by_activity_id = new.id and h.status = 'reserved'
       ) then
      raise exception 'a finished capture must not keep a reserved slot'
        using errcode = 'check_violation', constraint = 'family_tower_defenses_finished_capture_reservation';
    end if;
    return null;
  end
  $fn$;
  create constraint trigger family_tower_defenses_capture_holding
    after insert or update of status, result on family_tower_defenses
    deferrable initially deferred
    for each row execute function family_tower_defenses_check_capture_holding();

  -- 9. settings (O7): strict ownership checks are switched on by a manager after the initial holdings are entered
  create table family_tower_settings (
    key text primary key check (key in ('ownership_enforced')),
    value jsonb not null default 'false'::jsonb check (jsonb_typeof(value) = 'boolean'),
    updated_at timestamptz not null default now(),
    updated_by_family_member_id text null references family_members(id) on delete set null
  );
  insert into family_tower_settings (key, value) values ('ownership_enforced', 'false'::jsonb);
end
$p1$;
