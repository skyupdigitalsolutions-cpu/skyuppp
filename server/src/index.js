import env from './config/env.js';
import logger from './utils/logger.js';
import { connectDb, disconnectDb } from './db/connect.js';
import { createApp } from './app.js';
import { startSweeper } from './jobs/sweeper.js';

process.env.TZ = env.timezone;

// A crash inside a webhook handler must not take the whole bot down.
process.on('unhandledRejection', (reason) => logger.error({ reason }, 'unhandled rejection'));
process.on('uncaughtException', (err) => {
  logger.fatal({ err: err.stack }, 'uncaught exception');
  // Let the platform restart us rather than continue in an unknown state.
  setTimeout(() => process.exit(1), 1000);
});

async function main() {
  await connectDb();

  const app = createApp();
  const server = app.listen(env.port, '0.0.0.0', () => {
    logger.info({ port: env.port, env: env.nodeEnv, provider: env.waProvider }, 'abhicabs bot listening');
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 70_000;

  startSweeper();

  const shutdown = async (signal) => {
    logger.info({ signal }, 'shutting down');
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 15_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err: err.stack }, 'startup failed');
  process.exit(1);
});
