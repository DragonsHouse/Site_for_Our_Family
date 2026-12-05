import type { TowerCooldownStateRecord, TowerCooldownStatus, TowerRecord } from './tower-defense-models.js';

/**
 * Effective status of a tower's protective cooldown (КД), derived from the real end time at read time.
 *
 * - no state, no end time or an unparsable end time -> `missing`
 * - a stored `missing` stays `missing`: the Tower Guard card asked for an update, so the time it carries is not
 *   trusted until somebody enters a new one (only a new write replaces the row)
 * - otherwise `current` strictly before the end time, `stale` from the end time on
 *
 * `stale` means the protection ended; it says nothing about who holds the tower and never creates, closes or edits a
 * defense episode.
 */
export function effectiveCooldownStatus(
  state: Pick<TowerCooldownStateRecord, 'cooldownAt' | 'cooldownStatus'> | null | undefined,
  now: Date | string,
): TowerCooldownStatus {
  if (!state?.cooldownAt) return 'missing';
  if (state.cooldownStatus === 'missing') return 'missing';
  const endsAt = Date.parse(state.cooldownAt);
  const current = typeof now === 'string' ? Date.parse(now) : now.getTime();
  if (!Number.isFinite(endsAt) || !Number.isFinite(current)) return 'missing';
  return endsAt > current ? 'current' : 'stale';
}

/** Returns a copy of the tower whose `cooldownState.cooldownStatus` is the effective one; the input is not mutated. */
export function withEffectiveCooldown<T extends TowerRecord>(tower: T, now: Date | string): T {
  if (!tower.cooldownState) return { ...tower };
  return {
    ...tower,
    cooldownState: { ...tower.cooldownState, cooldownStatus: effectiveCooldownStatus(tower.cooldownState, now) },
  };
}
