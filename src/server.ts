import { createServer } from "http";
import { env } from "./config/env";
import { connectDatabase } from "./config/database";
import { redis } from "./config/redis";
import { initSocket } from "./config/socket";
import { startBackgroundWorkers } from "./workers/scheduler";
import app from "./app";
import logger from "./config/logger";

async function start() {
  await connectDatabase();
  redis.connect().catch(() => {});

  const server = createServer(app);
  initSocket(server);
  startBackgroundWorkers();

  server.listen(env.PORT, () => {
    logger.info(`SportzOS API started on port ${env.PORT}`);
    logger.info(`Environment: ${env.NODE_ENV}`);
    logger.info(`Health: http://localhost:${env.PORT}/health`);
    logger.info(`API: http://localhost:${env.PORT}/api/v1`);
    logger.info(`Docs: http://localhost:${env.PORT}/reference`);
  });

  process.on("SIGTERM", async () => {
    logger.info("SIGTERM received — shutting down");
    server.close();
    await redis.quit().catch(() => {});
    process.exit(0);
  });
}

start().catch((err) => {
  logger.error("Startup failed:", err);
  process.exit(1);
});
