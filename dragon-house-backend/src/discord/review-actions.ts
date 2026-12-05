import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import type { DiscordOrchestrationRepository } from './orchestration-repository.js';

/**
 * Operator tool for Discord actions whose outcome is unknown ("received" for too long).
 *
 *   npm run discord:actions:review -- list [--older-than-seconds 300]
 *   npm run discord:actions:review -- resolve <idempotencyKey> --as succeeded|failed --by <memberId> --note "<why>" --confirm
 *
 * It only records the operator's verdict. It NEVER executes or retries the action: the operator must first check in
 * the Hub what really happened (for example whether the member is a participant of the quest).
 */
export const DEFAULT_REVIEW_THRESHOLD_SECONDS = 300;

type Log = (line: string) => void;

export async function runDiscordActionReview(
  repository: DiscordOrchestrationRepository,
  argv: string[],
  log: Log = console.log,
  now: Date = new Date(),
): Promise<number> {
  const [command, ...rest] = argv;
  if (command === 'list') return list(repository, rest, log, now);
  if (command === 'resolve') return resolve(repository, rest, log);
  log('Usage: list [--older-than-seconds N] | resolve <idempotencyKey> --as succeeded|failed --by <memberId> --note "<why>" --confirm');
  return 64;
}

async function list(repository: DiscordOrchestrationRepository, argv: string[], log: Log, now: Date): Promise<number> {
  const { values } = parseArgs({ args: argv, options: { 'older-than-seconds': { type: 'string' } }, allowPositionals: false });
  const threshold = values['older-than-seconds'] ? Number(values['older-than-seconds']) : DEFAULT_REVIEW_THRESHOLD_SECONDS;
  if (!Number.isFinite(threshold) || threshold < 0) {
    log('--older-than-seconds must be a non-negative number.');
    return 64;
  }
  const actions = await repository.listUnresolvedActions(threshold);
  log(`Unresolved Discord actions older than ${threshold}s: ${actions.length}`);
  for (const action of actions) {
    log(
      JSON.stringify({
        idempotencyKey: action.idempotencyKey,
        action: action.action,
        sourceModule: action.sourceModule,
        sourceId: action.sourceId,
        familyMemberId: action.familyMemberId,
        errorCode: action.errorCode,
        createdAt: action.createdAt,
        ageSeconds: Math.round((now.getTime() - Date.parse(action.updatedAt)) / 1000),
      }),
    );
  }
  return 0;
}

async function resolve(repository: DiscordOrchestrationRepository, argv: string[], log: Log): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      as: { type: 'string' },
      by: { type: 'string' },
      note: { type: 'string' },
      confirm: { type: 'boolean', default: false },
    },
    allowPositionals: true,
  });
  const idempotencyKey = positionals[0];
  const resolution = values.as;
  if (!idempotencyKey) {
    log('An idempotency key is required.');
    return 64;
  }
  if (resolution !== 'succeeded' && resolution !== 'failed') {
    log('--as must be "succeeded" or "failed".');
    return 64;
  }
  if (!values.by?.trim() || !values.note?.trim()) {
    log('--by <memberId> and --note "<why>" are required.');
    return 64;
  }
  if (!values.confirm) {
    log(`Dry run: would mark ${idempotencyKey} as ${resolution}. The action is NOT executed or retried. Re-run with --confirm after checking the Hub.`);
    return 2;
  }
  const resolved = await repository.resolveUnresolvedAction({ idempotencyKey, resolution, resolvedBy: values.by, note: values.note });
  if (!resolved) {
    log(`No unresolved action with key ${idempotencyKey} (it does not exist or already has an outcome). Nothing changed.`);
    return 1;
  }
  log(`Recorded ${idempotencyKey} as ${resolved.status}. The action was not executed or retried.`);
  return 0;
}

async function main(): Promise<void> {
  const [{ loadConfig }, { createPgPool }, { PgDiscordOrchestrationRepository }] = await Promise.all([
    import('../config/env.js'),
    import('../db/pool.js'),
    import('./orchestration-repository.js'),
  ]);
  const pool = createPgPool(loadConfig());
  if (!pool) throw new Error('DATABASE_URL is required.');
  try {
    process.exitCode = await runDiscordActionReview(new PgDiscordOrchestrationRepository(pool), process.argv.slice(2));
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
