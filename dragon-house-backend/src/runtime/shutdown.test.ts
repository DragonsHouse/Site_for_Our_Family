import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createShutdownController, type ShutdownStep } from './shutdown.js';

function fakeLogger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

function neverResolves(): Promise<void> {
  return new Promise<void>(() => undefined);
}

describe('createShutdownController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs the steps in order, exits 0 for a signal and leaves no pending timers', async () => {
    const order: string[] = [];
    const exit = vi.fn();
    const controller = createShutdownController({
      logger: fakeLogger(),
      exit,
      timeoutMs: 15_000,
      stepTimeoutMs: 5_000,
      steps: [
        { name: 'one', run: async () => { order.push('one'); } },
        { name: 'two', run: () => { order.push('two'); } },
      ],
    });

    await controller.shutdown('SIGTERM');

    expect(order).toEqual(['one', 'two']);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('exits 1 after a fatal error even when all steps succeed', async () => {
    const exit = vi.fn();
    const controller = createShutdownController({
      logger: fakeLogger(),
      exit,
      timeoutMs: 15_000,
      stepTimeoutMs: 5_000,
      steps: [{ name: 'one', run: () => undefined }],
    });

    await controller.shutdown('fatal_error');

    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('arms the watchdog before the first step runs', async () => {
    let timersWhenFirstStepStarted = -1;
    const controller = createShutdownController({
      logger: fakeLogger(),
      exit: vi.fn(),
      timeoutMs: 15_000,
      stepTimeoutMs: 5_000,
      steps: [{ name: 'one', run: () => { timersWhenFirstStepStarted = vi.getTimerCount(); } }],
    });

    await controller.shutdown('SIGTERM');

    expect(timersWhenFirstStepStarted).toBeGreaterThanOrEqual(1);
  });

  it('abandons a hung step after its own limit, logs it and still runs the next steps', async () => {
    const order: string[] = [];
    const exit = vi.fn();
    const logger = fakeLogger();
    const controller = createShutdownController({
      logger,
      exit,
      timeoutMs: 60_000,
      stepTimeoutMs: 5_000,
      steps: [
        { name: 'postgres_pool', run: neverResolves },
        { name: 'after', run: () => { order.push('after'); } },
      ],
    });

    const done = controller.shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(5_000);
    await done;

    expect(order).toEqual(['after']);
    expect(logger.warn).toHaveBeenCalledWith('shutdown_step_timed_out', expect.objectContaining({ step: 'postgres_pool' }));
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('forces exit 1 when the whole shutdown exceeds the watchdog limit', async () => {
    const exit = vi.fn();
    const logger = fakeLogger();
    const controller = createShutdownController({
      logger,
      exit,
      timeoutMs: 1_000,
      stepTimeoutMs: 30_000,
      steps: [{ name: 'postgres_pool', run: neverResolves }],
    });

    void controller.shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(999);
    expect(exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
    expect(logger.error).toHaveBeenCalledWith('shutdown_watchdog_fired', expect.objectContaining({ signal: 'SIGTERM' }));
  });

  it('does not call exit a second time when a hung step finishes after the watchdog fired', async () => {
    const exit = vi.fn();
    let release: () => void = () => undefined;
    const steps: ShutdownStep[] = [{ name: 'slow', run: () => new Promise<void>((resolve) => { release = resolve; }) }];
    const controller = createShutdownController({ logger: fakeLogger(), exit, timeoutMs: 1_000, stepTimeoutMs: 30_000, steps });

    void controller.shutdown('fatal_error');
    await vi.advanceTimersByTimeAsync(1_000);
    release();
    await vi.advanceTimersByTimeAsync(10);

    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('keeps going when a step throws and keeps the exit code of the reason', async () => {
    const order: string[] = [];
    const exit = vi.fn();
    const logger = fakeLogger();
    const controller = createShutdownController({
      logger,
      exit,
      timeoutMs: 15_000,
      stepTimeoutMs: 5_000,
      steps: [
        { name: 'discord_disconnect', run: async () => { throw new Error('boom token=secret'); } },
        { name: 'after', run: () => { order.push('after'); } },
      ],
    });

    await controller.shutdown('SIGINT');

    expect(order).toEqual(['after']);
    expect(logger.warn).toHaveBeenCalledWith('shutdown_step_failed', expect.objectContaining({ step: 'discord_disconnect' }));
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('runs only once for repeated calls and a repeated signal', async () => {
    const run = vi.fn(async () => undefined);
    const exit = vi.fn();
    const controller = createShutdownController({
      logger: fakeLogger(),
      exit,
      timeoutMs: 15_000,
      stepTimeoutMs: 5_000,
      steps: [{ name: 'one', run }],
    });

    const first = controller.shutdown('SIGTERM');
    const second = controller.shutdown('SIGINT');
    await Promise.all([first, second]);

    expect(run).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
    expect(controller.isShuttingDown()).toBe(true);
  });

  it('does not leak an unhandled rejection when an abandoned step rejects later', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      let fail: (error: Error) => void = () => undefined;
      const controller = createShutdownController({
        logger: fakeLogger(),
        exit: vi.fn(),
        timeoutMs: 60_000,
        stepTimeoutMs: 1_000,
        steps: [{ name: 'slow', run: () => new Promise<void>((_resolve, reject) => { fail = reject; }) }],
      });

      const done = controller.shutdown('SIGTERM');
      await vi.advanceTimersByTimeAsync(1_000);
      await done;
      fail(new Error('late failure'));
      await vi.advanceTimersByTimeAsync(10);
      await Promise.resolve();

      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });
});
