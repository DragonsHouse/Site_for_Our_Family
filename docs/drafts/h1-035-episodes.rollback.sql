-- SUPERSEDED 2026-12-06 for Dragon House's own activities by docs/drafts/p1-tower-activities-core.draft.sql (openspec/changes/add-tower-activities-core).
-- Kept only as a reference for the OPTIONAL Tower Guard observation adapter (signal ledger, candidates). Do not apply as the core.

-- ROLLBACK of the DRAFT 035 (H1/S2). Run inside one transaction by an operator, never by the migration runner.
-- It refuses to run once any tower has more than one episode, because the old unique index could not be restored
-- without losing history. In that case the rollback is "turn the feature flag off"; the schema stays harmlessly in place.
-- After a successful rollback also delete the '035_...' row from the migrations table so the runner re-applies it later.

do $$
begin
  if exists (
    select 1
      from family_tower_defenses
     where external_source is not null and external_id is not null
     group by external_source, external_id
    having count(*) > 1
  ) then
    raise exception 'rollback of 035 refused: at least one tower has more than one episode; keep the schema and disable auto-accept instead';
  end if;
end
$$;

-- Restore the old identity first (fails loudly if it cannot be restored), then remove the new objects.
create unique index if not exists idx_family_tower_defenses_external_identity
  on family_tower_defenses (external_source, external_id)
  where external_source is not null and external_id is not null;

drop index if exists idx_family_tower_defenses_one_open_episode;
drop index if exists idx_family_tower_defenses_external_episode;

drop table if exists family_tower_episode_candidates;
drop table if exists family_tower_signal_ledger;

alter table family_tower_defenses drop column if exists episode_key;
