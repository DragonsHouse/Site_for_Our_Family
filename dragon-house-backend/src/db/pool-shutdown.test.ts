import type pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseCloser } from './pool.js';

const shutdownSignals = ['SIGINT', 'SIGTERM'] as const;

function fakePool(end: () => Promise<void> = async () => undefined) {
  return { end: vi.fn(end) } as unknown as pg.Pool & { end: ReturnType<typeof vi.fn> };
}

describe('createDatabaseCloser', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not register its own signal handlers or exit the process (M2b: the shutdown controller owns that)', () => {
    const before = shutdownSignals.map((signal) => process.listenerCount(signal));
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);

    createDatabaseCloser(fakePool());

    expect(shutdownSignals.map((signal) => process.listenerCount(signal))).toEqual(before);
    expect(exit).not.toHaveBeenCalled();
  });

  it('returns an idempotent close that ends the pool exactly once', async () => {
    const pool = fakePool();
    const close = createDatabaseCloser(pool);

    await close();
    await close();

    expect(pool.end).toHaveBeenCalledTimes(1);
  });

  it('shares one in-flight close between concurrent callers and propagates its failure to both', async () => {
    const pool = fakePool(async () => { throw new Error('pool.end failed'); });
    const close = createDatabaseCloser(pool);

    const results = await Promise.allSettled([close(), close()]);

    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(pool.end).toHaveBeenCalledTimes(1);
  });
});
