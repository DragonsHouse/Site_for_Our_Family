export type ShutdownReason = NodeJS.Signals | 'server_close' | 'fatal_error';

export type ShutdownStep = {
  name: string;
  run: () => Promise<unknown> | unknown;
};

export type ShutdownLogger = {
  info: (event: string, fields?: Record<string, unknown>) => void;
  warn: (event: string, fields?: Record<string, unknown>) => void;
  error: (event: string, fields?: Record<string, unknown>) => void;
};

export type ShutdownControllerOptions = {
  steps: ShutdownStep[];
  /** Hard limit for the whole shutdown. When it expires the process is forced to exit with code 1. */
  timeoutMs: number;
  /** Limit for each step; a step that exceeds it is abandoned and the next step runs. */
  stepTimeoutMs: number;
  exit: (code: number) => void;
  logger: ShutdownLogger;
};

export type ShutdownController = {
  shutdown: (reason: ShutdownReason) => Promise<void>;
  isShuttingDown: () => boolean;
};

type StepOutcome = 'done' | 'failed' | 'timed_out';

/**
 * One-shot, bounded shutdown. The watchdog is armed before the first step runs, so a hung PostgreSQL pool,
 * Discord client or open handle can never keep a crashed or terminated process alive.
 * Exit code: 1 after a fatal error or when the watchdog fires, otherwise 0.
 */
export function createShutdownController(options: ShutdownControllerOptions): ShutdownController {
  const { steps, timeoutMs, stepTimeoutMs, exit, logger } = options;
  let started: Promise<void> | null = null;
  let exited = false;

  const exitOnce = (code: number): void => {
    if (exited) return;
    exited = true;
    exit(code);
  };

  async function runStep(step: ShutdownStep): Promise<StepOutcome> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timed_out'>((resolve) => {
      timer = setTimeout(() => resolve('timed_out'), stepTimeoutMs);
    });
    const attempt = (async (): Promise<StepOutcome> => {
      try {
        await step.run();
        return 'done';
      } catch (error) {
        logger.warn('shutdown_step_failed', {
          step: step.name,
          message: error instanceof Error ? error.message : 'unknown',
        });
        return 'failed';
      }
    })();
    try {
      const outcome = await Promise.race([attempt, timeout]);
      if (outcome === 'timed_out') {
        logger.warn('shutdown_step_timed_out', { step: step.name, limitMs: stepTimeoutMs });
      }
      return outcome;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function execute(reason: ShutdownReason): Promise<void> {
    const watchdog = setTimeout(() => {
      logger.error('shutdown_watchdog_fired', { signal: reason, limitMs: timeoutMs });
      exitOnce(1);
    }, timeoutMs);
    logger.info('backend_shutdown_started', { signal: reason });
    try {
      for (const step of steps) {
        await runStep(step);
      }
      logger.info('backend_shutdown_complete', { signal: reason });
    } finally {
      clearTimeout(watchdog);
    }
    exitOnce(reason === 'fatal_error' ? 1 : 0);
  }

  return {
    shutdown(reason) {
      if (!started) started = execute(reason);
      return started;
    },
    isShuttingDown: () => started !== null,
  };
}
