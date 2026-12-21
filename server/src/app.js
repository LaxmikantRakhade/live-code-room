// HTTP layer: security headers, health check, ICE server list and (in production) the React build.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import compression from "compression";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";

const DIST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");

const STUN_SERVERS = ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"];

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"], // WebAssembly for the noise filter, not JavaScript eval
          // Monaco and React set inline styles at runtime.
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
          fontSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          workerSrc: ["'self'", "blob:"],
          mediaSrc: ["'self'", "blob:"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          ...(config.isProduction ? { upgradeInsecureRequests: [] } : {}),
        },
      },
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: config.isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
    }),
  );
  app.use((req, res, next) => {
    res.setHeader("Permissions-Policy", "microphone=(self), camera=(), geolocation=(), payment=(), usb=()");
    next();
  });
  app.use(compression());

  app.get("/health", (req, res) => {
    res.set("Cache-Control", "no-store").json({ status: "ok" });
  });

  // STUN discovers the public address; TURN relays audio when a direct connection is impossible.
  app.get("/ice", (req, res) => {
    const iceServers = [{ urls: STUN_SERVERS }];
    if (config.turn) iceServers.push(config.turn);
    res.set("Cache-Control", "no-store").json({ iceServers });
  });

  if (fs.existsSync(DIST_DIR)) {
    // Hashed assets never change, so they can be cached for a year; index.html must always be revalidated.
    app.use(
      "/assets",
      express.static(path.join(DIST_DIR, "assets"), { immutable: true, maxAge: "1y", index: false, fallthrough: false }),
    );
    app.use(express.static(DIST_DIR, { index: false, maxAge: "1h" }));
    app.get(/^\/(?:room\/[a-z0-9]{6,32}\/?)?$/, (req, res) => {
      if (req.path !== "/") res.set("X-Robots-Tag", "noindex"); // rooms are private
      res.set("Cache-Control", "no-cache").sendFile(path.join(DIST_DIR, "index.html"));
    });
  }

  app.use((req, res) => res.status(404).json({ error: "Not found" }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    res.status(status).json({ error: status === 404 ? "Not found" : "Internal server error" });
  });

  return app;
}
