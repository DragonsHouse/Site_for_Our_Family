-- READ-ONLY preflight for the P1 draft. Run it (with the owner's permission) against a COPY or the target database before
-- applying P1. It changes nothing. Every query should return zero rows; a non-empty result is what the migration would refuse.

-- 1. Towers that already have several open activities (the new unique index would be impossible).
select t.tower_code, t.name, count(*) as open_activities,
       string_agg(d.id::text || ' [' || d.status || ', ' || coalesce(d.external_source, 'hub') || ']', '; ' order by d.starts_at) as rows
  from family_tower_defenses d
  join family_towers t on t.id = d.tower_id
 where d.status in ('draft', 'scheduled', 'gathering', 'active')
 group by t.tower_code, t.name
having count(*) > 1
 order by open_activities desc, t.tower_code;

-- 2. Open activities that carry a result other than 'pending'.
select id, tower_id, status, result from family_tower_defenses
 where status in ('draft', 'scheduled', 'gathering', 'active') and result <> 'pending';

-- 3. Completed activities without a final result.
select id, tower_id, status, result from family_tower_defenses
 where status = 'completed' and result not in ('defended', 'lost');

-- Informational (no action needed): current shape of the data.
select status, result, count(*) from family_tower_defenses group by status, result order by status, result;
select coalesce(external_source, 'hub') as origin, status, count(*) from family_tower_defenses group by 1, 2 order by 1, 2;
