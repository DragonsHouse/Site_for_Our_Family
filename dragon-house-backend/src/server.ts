import { getMissingDiscordConfig, loadConfig, validateProductionConfig } from './config/env.js';
import { createApp } from './app.js';
import { maskSensitiveValue } from './config/env.js';
import { createDatabaseCloser, verifyDatabaseConnection } from './db/pool.js';
import { assertConnectedE2eDatabase } from './e2e/e2e-db-guard.js';
import { DiscordAutoSyncService } from './discord/auto-sync-service.js';
import { DiscordTowerGuardAutoSyncService } from './discord/tower-guard-auto-sync-service.js';
import { createLogger } from './logging/logger.js';
import { createShutdownController, type ShutdownStep } from './runtime/shutdown.js';

const config = loadConfig();
const logger = createLogger(config);
const productionConfigErrors = validateProductionConfig(config);
if (productionConfigErrors.length > 0) {
  throw new Error(`Invalid production configuration: missing ${productionConfigErrors.join(', ')}`);
}
const { app, discordService, discordSyncEngineService, towerDefenseService, pgPool } = createApp(config);
const missingDiscordConfig = getMissingDiscordConfig(config);

if (missingDiscordConfig.length > 0) {
  logger.warn('discord_integration_disabled', { missing: missingDiscordConfig, status: discordService.getStatus().status });
}

const discordAutoSync = new DiscordAutoSyncService(config, discordSyncEngineService, logger);
const discordTowerGuardAutoSync = new DiscordTowerGuardAutoSyncService(config, discordService, towerDefenseService, logger);

const closeDatabase = pgPool ? createDatabaseCloser(pgPool) : null;

if (pgPool) {
  try {
    await verifyDatabaseConnection(pgPool);
    if (config.e2eTestMode) await assertConnectedE2eDatabase(pgPool, config);
    logger.info('postgres_connection_verified');
  } catch (error) {
    logger.error('postgres_connection_failed', {
      message: error instanceof Error ? error.message : 'unknown',
      databaseUrl: maskSensitiveValue(config.databaseUrl),
    });
  }
}

const server = app.listen(config.port, () => {
  logger.info('backend_listening', { port: config.port });
  if (config.discord.orchestration.enabled || config.discord.towerSync.enabled) {
    discordService.connect().catch(() => {
      logger.error('discord_orchestration_connect_failed', { reason: 'Discord gateway connection failed' });
    });
  }
  discordAutoSync.start();
  discordTowerGuardAutoSync.start();
});

const shutdownSteps: ShutdownStep[] = [
  {
    name: 'auto_sync_stop',
    run: () => {
      discordAutoSync.stop();
      discordTowerGuardAutoSync.stop();
    },
  },
  { name: 'discord_disconnect', run: () => discordService.disconnect() },
  { name: 'http_server', run: () => new Promise<void>((resolve) => { server.close(() => resolve()); }) },
];
if (closeDatabase) shutdownSteps.push({ name: 'postgres_pool', run: closeDatabase });

// Single owner of shutdown: bounded steps plus a watchdog armed before the first step (M2/M2b).
const shutdownController = createShutdownController({
  steps: shutdownSteps,
  timeoutMs: config.shutdownTimeoutMs,
  stepTimeoutMs: config.shutdownStepTimeoutMs,
  exit: (code) => process.exit(code),
  logger,
});

function terminateAfterFatalFailure(kind: 'uncaught_exception' | 'unhandled_rejection', error: unknown): void {
  logger.error('fatal_process_failure', {
    kind,
    errorType: error instanceof Error ? error.name : 'UnknownError',
    action: 'graceful_shutdown_then_nonzero_exit',
  });
  if (shutdownController.isShuttingDown()) return;
  void shutdownController.shutdown('fatal_error');
}

// `on`, not `once`: a second fatal error during shutdown is logged and bounded by the watchdog instead of
// falling back to Node's default crash handling in the middle of an orderly shutdown.
process.on('uncaughtException', (error) => terminateAfterFatalFailure('uncaught_exception', error));
process.on('unhandledRejection', (reason) => terminateAfterFatalFailure('unhandled_rejection', reason));

process.once('SIGTERM', () => {
  void shutdownController.shutdown('SIGTERM');
});

process.once('SIGINT', () => {
  void shutdownController.shutdown('SIGINT');
});

server.on('close', () => {
  if (!shutdownController.isShuttingDown()) void shutdownController.shutdown('server_close');
});
