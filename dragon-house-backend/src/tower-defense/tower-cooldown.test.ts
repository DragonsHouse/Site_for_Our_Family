import { describe, expect, it } from 'vitest';
import { effectiveCooldownStatus, withEffectiveCooldown } from './tower-cooldown.js';
import type { TowerCooldownStateRecord, TowerRecord } from './tower-defense-models.js';

const END = '2026-08-12T15:00:00.000Z';

function state(overrides: Partial<TowerCooldownStateRecord> = {}): TowerCooldownStateRecord {
  return {
    towerId: 'tower-1',
    cooldownAt: END,
    cooldownStatus: 'current',
    source: 'hub',
    sourceChannelId: null,
    sourceMessageId: null,
    sourceAuthorId: 'owner-id',
    missingConditionKey: null,
    lastKdReminderAt: null,
    lastKdReminderReason: null,
    lastKdReminderResult: null,
    lastKdReminderError: null,
    reminderCycleResolvedAt: null,
    metadata: {},
    updatedAt: '2026-08-12T10:00:00.000Z',
    ...overrides,
  };
}

function tower(cooldownState: TowerCooldownStateRecord | null | undefined): TowerRecord {
  return {
    id: 'tower-1',
    towerCode: 'LS-01',
    name: 'Tower',
    locationLabel: 'Gate',
    mapMetadata: {},
    imageAssetId: null,
    iconAssetId: null,
    isActive: true,
    externalSource: null,
    externalId: null,
    metadata: {},
    createdAt: '2026-08-12T10:00:00.000Z',
    updatedAt: '2026-08-12T10:00:00.000Z',
    cooldownState,
  };
}

describe('effectiveCooldownStatus', () => {
  it('is current strictly before the end time and stale from the end time on', () => {
    expect(effectiveCooldownStatus(state(), '2026-08-12T14:59:59.999Z')).toBe('current');
    expect(effectiveCooldownStatus(state(), END)).toBe('stale');
    expect(effectiveCooldownStatus(state(), '2026-08-13T00:00:00.000Z')).toBe('stale');
  });

  it('ignores the stored status for a time-based value, so an old stored "current" expires by itself', () => {
    expect(effectiveCooldownStatus(state({ cooldownStatus: 'current' }), '2026-08-12T16:00:00.000Z')).toBe('stale');
    expect(effectiveCooldownStatus(state({ cooldownStatus: 'stale' }), '2026-08-12T14:00:00.000Z')).toBe('current');
  });

  it('is missing without a time, with an unparsable time, and when there is no state at all', () => {
    expect(effectiveCooldownStatus(state({ cooldownAt: null, cooldownStatus: 'missing' }), END)).toBe('missing');
    expect(effectiveCooldownStatus(state({ cooldownAt: 'not-a-date' }), END)).toBe('missing');
    expect(effectiveCooldownStatus(null, END)).toBe('missing');
    expect(effectiveCooldownStatus(undefined, END)).toBe('missing');
  });

  it('keeps a stored "missing" (the bot card asked for an update) missing even when a future time is stored', () => {
    expect(effectiveCooldownStatus(state({ source: 'discord', cooldownStatus: 'missing' }), '2026-08-12T12:00:00.000Z')).toBe('missing');
  });

  it('accepts a Date as well as an ISO string', () => {
    expect(effectiveCooldownStatus(state(), new Date('2026-08-12T16:00:00.000Z'))).toBe('stale');
  });
});

describe('withEffectiveCooldown', () => {
  it('returns a copy with the effective status and does not mutate the stored record', () => {
    const stored = tower(state({ cooldownStatus: 'current' }));

    const shown = withEffectiveCooldown(stored, '2026-08-12T16:00:00.000Z');

    expect(shown.cooldownState?.cooldownStatus).toBe('stale');
    expect(stored.cooldownState?.cooldownStatus).toBe('current');
    expect(shown).not.toBe(stored);
    expect(shown.cooldownState?.cooldownAt).toBe(END);
  });

  it('leaves a tower without a cooldown state untouched and never invents ownership or defense data', () => {
    const noState = tower(null);
    const shown = withEffectiveCooldown(noState, END);

    expect(shown.cooldownState).toBeNull();
    expect(Object.keys(shown).sort()).toEqual(Object.keys(noState).sort());
    expect(shown.isActive).toBe(true);
  });
});
