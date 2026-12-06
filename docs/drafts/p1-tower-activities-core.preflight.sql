-- READ-ONLY preflight for the P1 draft v2. It changes nothing.
-- OWNER RULE (2026-12-06, O8): it must NOT be run against production, not even read-only. Run it only against the isolated test
-- database, a local schema, or a copy that the owner explicitly supplies. Every query should return zero rows; a non-empty
-- result is what the migration would refuse.

-- 1. Towers with several LIVE (gathering/active) activities: the new unique index would be impossible.
select t.tower_code, t.name, count(*) as live_activities,
       string_agg(d.id::text || ' [' || d.status || ', ' || coalesce(d.external_source, 'hub') || ']', '; ' order by d.starts_at) as rows
  from family_tower_defenses d
  join family_towers t on t.id = d.tower_id
 where d.status in ('gathering', 'active')
 group by t.tower_code, t.name
having count(*) > 1
 order by live_activities desc, t.tower_code;

-- 2. Open activities that carry a result other than 'pending'.
select id, tower_id, status, result from family_tower_defenses
 where status in ('draft', 'scheduled', 'gathering', 'active') and result <> 'pending';

-- 3. Completed activities without a final result.
select id, tower_id, status, result from family_tower_defenses
 where status = 'completed' and result not in ('defended', 'lost');

-- Informational (no action needed): planning rows are never limited, so several scheduled/draft rows per tower are fine.
select status, result, count(*) from family_tower_defenses group by status, result order by status, result;
select t.tower_code, count(*) as planned_rows from family_tower_defenses d join family_towers t on t.id = d.tower_id
 where d.status in ('draft', 'scheduled') group by t.tower_code having count(*) > 1 order by planned_rows desc;
