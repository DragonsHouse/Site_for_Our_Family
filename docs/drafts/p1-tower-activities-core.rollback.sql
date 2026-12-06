-- ROLLBACK of the DRAFT v2 P1 "Tower Activities core". Run by an operator inside one transaction, never by the migration runner.
-- It refuses (changing nothing) as soon as data exists that the old schema cannot represent. In that case the rollback is
-- "stop using the new features"; the schema is harmless and stays in place.
-- After a successful rollback delete the migration's row from the migrations table so the runner re-applies it later.

do $p1rb$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = current_schema() and table_name = 'family_tower_defenses' and column_name = 'activity_type'
  ) then
    raise notice 'P1 is not applied; nothing to roll back';
    return;
  end if;

  if exists (select 1 from family_tower_defenses where activity_type = 'capture') then
    raise exception 'rollback refused: capture activities exist (the old schema has no activity type)';
  end if;
  if exists (select 1 from family_tower_defenses where status = 'awaiting_result') then
    raise exception 'rollback refused: activities are awaiting a result; confirm or cancel them first';
  end if;
  if exists (select 1 from family_tower_defenses where result in ('captured', 'failed')) then
    raise exception 'rollback refused: rows carry the results captured/failed';
  end if;
  if exists (select 1 from family_tower_holdings) then
    raise exception 'rollback refused: holdings exist; export them first (they would be lost)';
  end if;
  if exists (select 1 from family_tower_settings where value = 'true'::jsonb) then
    raise exception 'rollback refused: a tower setting is switched on; switch it off and note the decision first';
  end if;

  drop trigger if exists family_tower_defenses_capture_holding on family_tower_defenses;
  drop function if exists family_tower_defenses_check_capture_holding();
  drop trigger if exists family_tower_defenses_commander_before_active on family_tower_defenses;
  drop function if exists family_tower_defenses_require_commander();
  drop trigger if exists family_tower_defenses_terminal_immutable on family_tower_defenses;
  drop function if exists family_tower_defenses_guard_terminal();
  drop index if exists idx_family_tower_defenses_one_live_per_tower_type;

  alter table family_tower_defenses drop constraint if exists family_tower_defenses_completed_result_check;
  alter table family_tower_defenses drop constraint if exists family_tower_defenses_open_result_pending_check;
  alter table family_tower_defenses drop constraint if exists family_tower_defenses_type_result_check;
  alter table family_tower_defenses drop constraint if exists family_tower_defenses_activity_type_check;

  alter table family_tower_defenses drop constraint if exists family_tower_defenses_result_check;
  alter table family_tower_defenses
    add constraint family_tower_defenses_result_check check (result in ('pending', 'defended', 'lost', 'cancelled'));
  alter table family_tower_defenses drop constraint if exists family_tower_defenses_status_check;
  alter table family_tower_defenses
    add constraint family_tower_defenses_status_check
    check (status in ('draft', 'scheduled', 'gathering', 'active', 'completed', 'cancelled'));

  drop table if exists family_tower_settings;
  drop table if exists family_tower_holdings;
  alter table family_tower_defenses drop column if exists activity_type;
end
$p1rb$;
