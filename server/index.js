// Entry point: HTTP server + Socket.IO, with origin checks and graceful shutdown.

import { createServer } from "node:http";
import { Server } from "socket.io";
import { createApp } from "./src/app.js";
import { config } from "./src/config.js";
import { logger } from "./src/logger.js";
import { runnerInfo } from "./src/runner.js";
import { attachSocketHandlers } from "./src/socketHandlers.js";

/**
 * Browsers always send an Origin header on WebSocket and polling requests. Only accept the configured
 * origins, or by default the same host that served the page. Requests without an Origin (non-browser
 * clients) cannot be prevented this way anyway, and are subject to the same rate limits.
 */
function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (config.allowedOrigins.length) return config.allowedOrigins.includes(origin);
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

const rooms = new Map();
const app = createApp(rooms);
const httpServer = createServer(app);
const io = new Server(httpServer, {
  serveClient: false,
  maxHttpBufferSize: config.limits.maxSocketPayloadBytes,
  pingInterval: 20_000,
  pingTimeout: 20_000,
  allowRequest: (req, callback) => callback(null, isAllowedOrigin(req)),
});
const realtime = attachSocketHandlers(io, rooms);

httpServer.listen(config.port, () => {
  logger.info("server listening", {
    port: config.port,
    env: process.env.NODE_ENV || "development",
    runnerResourceLimits: runnerInfo.hasPrlimit,
    runnerSeparateUsers: runnerInfo.separateUsers,
    runnerSystemCallFilter: runnerInfo.filtered,
  });
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("shutting down", { signal });
  io.emit("server-restarting");
  realtime.close();
  io.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

process.on("unhandledRejection", (err) => logger.error("unhandled promise rejection", { err: err?.stack || String(err) }));
process.on("uncaughtException", (err) => {
  // State may be corrupt after an uncaught exception: log it and let the platform restart the process.
  logger.error("uncaught exception", { err: err?.stack || String(err) });
  process.exit(1);
});
