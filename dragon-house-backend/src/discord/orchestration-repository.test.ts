import { describe, expect, it } from 'vitest';
import { PgDiscordOrchestrationRepository } from './orchestration-repository.js';
import type { SaveDiscordActionInput } from './orchestration-models.js';

describe('PgDiscordOrchestrationRepository interaction claims', () => {
  it('uses the unique idempotency key as an atomic first-writer claim', async () => {
    const statements: string[] = [];
    const pool = {
      query: async (sql: string) => {
        statements.push(sql);
        return { rows: statements.length === 1 ? [{ idempotency_key: 'interaction-1' }] : [] };
      },
    };
    const repository = new PgDiscordOrchestrationRepository(pool as never);

    await expect(repository.claimAction(action())).resolves.toBe(true);
    await expect(repository.claimAction(action())).resolves.toBe(false);

    expect(statements).toHaveLength(2);
    // Untargeted so that a race on either unique index (idempotency_key or interaction_id) yields false, not a 23505 error.
    expect(statements[0]).toContain('on conflict do nothing');
    expect(statements[0]).not.toContain('on conflict (idempotency_key)');
    expect(statements[0]).toContain('returning idempotency_key');
  });
});

function action(): SaveDiscordActionInput {
  return {
    interactionId: 'interaction-1',
    idempotencyKey: 'interaction-1',
    guildId: 'guild-1',
    channelId: 'channel-1',
    messageId: 'message-1',
    discordUserId: 'user-1',
    action: 'join',
    sourceModule: 'family_quests',
    sourceId: 'quest-1',
    status: 'received',
    metadata: {},
  };
}
