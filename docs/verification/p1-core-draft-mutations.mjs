// Mutation check for the P1 draft v2: every mutant removes one safeguard from the SQL draft and the probe must then FAIL.
// Run through run-safe.ps1 from the repository root. Throwaway files only in the OS temp directory.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const draftPath = resolve(here, '..', 'drafts', 'p1-tower-activities-core.draft.sql');
const probe = join(here, 'p1-core-draft-probe.mjs');
const original = readFileSync(draftPath, 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'p1-mut-'));

const mutants = [
  ['live index also covers draft/scheduled (O4 regression)', (s) => s.replace("where status in ('gathering', 'active', 'awaiting_result');", "where status in ('draft', 'scheduled', 'gathering', 'active', 'awaiting_result');")],
  ['live index drops awaiting_result', (s) => s.replace("where status in ('gathering', 'active', 'awaiting_result');", "where status in ('gathering', 'active');")],
  ['live index ignores the activity type (capture blocks defense)', (s) => s.replace('(tower_id, activity_type)', '(tower_id)')],
  ['terminal immutability trigger removed', (s) => s.replace(/create trigger family_tower_defenses_terminal_immutable[\s\S]*?;/u, '')],
  ['commander trigger removed', (s) => s.replace(/create trigger family_tower_defenses_commander_before_active[\s\S]*?;/u, '')],
  ['deferred capture/holding constraint trigger removed', (s) => s.replace(/create constraint trigger family_tower_defenses_capture_holding[\s\S]*?;/u, '')],
  ['slot uniqueness ignores reserved holdings', (s) => s.replace('on family_tower_holdings (slot) where status in (\'reserved\', \'held\');', 'on family_tower_holdings (slot) where status in (\'held\');')],
  ['tower uniqueness ignores reserved holdings', (s) => s.replace('on family_tower_holdings (tower_id) where status in (\'reserved\', \'held\');', 'on family_tower_holdings (tower_id) where status in (\'held\');')],
  ['slot range widened to 4', (s) => s.replace('check (slot between 1 and 3)', 'check (slot between 1 and 4)')],
  ['open rows may carry a result', (s) => s.replace(/add constraint family_tower_defenses_open_result_pending_check[\s\S]*?;/u, "add constraint family_tower_defenses_open_result_pending_check check (true);")],
  ['guard against live duplicates removed', (s) => s.replace("where status in ('gathering', 'active')", "where status in ('gathering') and false")],
  ['settings default flipped to enforced', (s) => s.replace("'ownership_enforced', 'false'::jsonb", "'ownership_enforced', 'true'::jsonb")],
];

let caught = 0;
const lines = [];
for (const [name, mutate] of mutants) {
  const mutated = mutate(original);
  if (mutated === original) { lines.push(`NO-OP MUTANT (pattern did not match): ${name}`); continue; }
  const file = join(dir, `m${lines.length}.sql`);
  writeFileSync(file, mutated);
  const run = spawnSync(process.execPath, [probe], { env: { ...process.env, P1_DRAFT_FILE: file }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = `${run.stdout}${run.stderr}`;
  const failed = /^FAIL /mu.test(out) || /PROBE ERROR/u.test(out) || run.status !== 0;
  if (failed) caught += 1;
  const failures = (out.match(/^FAIL .*/gmu) ?? []).length;
  lines.push(`${failed ? 'CAUGHT    ' : 'NOT CAUGHT'}  ${name}  (failing checks: ${failures})`);
}
console.log(lines.join('\n'));
console.log(`\nMUTATION SUMMARY: ${caught}/${mutants.length} mutants caught`);
process.exit(caught === mutants.length && !lines.some((l) => l.startsWith('NO-OP')) ? 0 : 1);
