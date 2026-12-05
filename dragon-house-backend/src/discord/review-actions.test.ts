import { afterEach, describe, expect, it, vi } from 'vitest';
import { InMemoryDiscordOrchestrationRepository } from './orchestration-repository.js';
import { runDiscordActionReview } from './review-actions.js';
import type { SaveDiscordActionInput } from './orchestration-models.js';

function action(key: string, status: SaveDiscordActionInput['status'] = 'received'): SaveDiscordActionInput {
  return {
    interactionId: key,
    idempotencyKey: key,
    guildId: 'guild-1',
    channelId: 'channel-1',
    discordUserId: 'user-1',
    action: 'join',
    sourceModule: 'family_quests',
    sourceId: 'quest-1',
    status,
    metadata: {},
  };
}

async function run(repository: InMemoryDiscordOrchestrationRepository, argv: string[], now = new Date(Date.now() + 10 * 60_000)) {
  const lines: string[] = [];
  const code = await runDiscordActionReview(repository, argv, (line) => lines.push(line), now);
  return { code, lines };
}

describe('Discord action review tool', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lists only received actions older than the threshold', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T10:00:00.000Z'));
    const repository = new InMemoryDiscordOrchestrationRepository();
    await repository.claimAction(action('stale-1'));
    await repository.saveAction(action('done-1', 'succeeded'));
    vi.setSystemTime(new Date('2026-12-05T10:10:00.000Z'));

    const { code, lines } = await run(repository, ['list', '--older-than-seconds', '60'], new Date());

    expect(code).toBe(0);
    expect(lines[0]).toContain(': 1');
    expect(lines.join('\n')).toContain('stale-1');
    expect(lines.join('\n')).not.toContain('done-1');
  });

  it('does not list fresh actions', async () => {
    const repository = new InMemoryDiscordOrchestrationRepository();
    await repository.claimAction(action('fresh-1'));

    const { lines } = await run(repository, ['list', '--older-than-seconds', '3600'], new Date());

    expect(lines[0]).toContain(': 0');
  });

  it('refuses to resolve without --confirm and changes nothing (dry run)', async () => {
    const repository = new InMemoryDiscordOrchestrationRepository();
    await repository.claimAction(action('k1'));

    const { code, lines } = await run(repository, ['resolve', 'k1', '--as', 'succeeded', '--by', 'owner-1', '--note', 'checked']);

    expect(code).toBe(2);
    expect(lines.join(' ')).toContain('NOT executed');
    expect((await repository.findActionByIdempotencyKey('k1'))?.status).toBe('received');
  });

  it('requires a valid verdict, resolver and note', async () => {
    const repository = new InMemoryDiscordOrchestrationRepository();
    await repository.claimAction(action('k1'));

    expect((await run(repository, ['resolve', 'k1', '--as', 'maybe', '--by', 'o', '--note', 'n', '--confirm'])).code).toBe(64);
    expect((await run(repository, ['resolve', 'k1', '--as', 'failed', '--note', 'n', '--confirm'])).code).toBe(64);
    expect((await run(repository, ['resolve', 'k1', '--as', 'failed', '--by', 'o', '--confirm'])).code).toBe(64);
    expect((await run(repository, ['resolve', '--as', 'failed', '--by', 'o', '--note', 'n', '--confirm'])).code).toBe(64);
    expect((await repository.findActionByIdempotencyKey('k1'))?.status).toBe('received');
  });

  it('records the verdict with --confirm and never touches settled actions', async () => {
    const repository = new InMemoryDiscordOrchestrationRepository();
    await repository.claimAction(action('k1'));
    await repository.saveAction(action('k2', 'succeeded'));

    const done = await run(repository, ['resolve', 'k1', '--as', 'failed', '--by', 'owner-1', '--note', 'not a participant in Hub', '--confirm']);
    const settled = await run(repository, ['resolve', 'k2', '--as', 'failed', '--by', 'owner-1', '--note', 'oops', '--confirm']);

    expect(done.code).toBe(0);
    expect((await repository.findActionByIdempotencyKey('k1'))?.status).toBe('failed');
    expect(settled.code).toBe(1);
    expect((await repository.findActionByIdempotencyKey('k2'))?.status).toBe('succeeded');
  });

  it('prints usage for an unknown command', async () => {
    const { code, lines } = await run(new InMemoryDiscordOrchestrationRepository(), ['retry']);
    expect(code).toBe(64);
    expect(lines.join(' ')).toContain('Usage');
  });
});
