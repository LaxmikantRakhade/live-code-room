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

/** @param {Map<string, import("./room.js").Room>} rooms */
export function createApp(rooms) {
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

  // Stickers made by people. Uploading needs the key given to people in the room; the header also rules out other sites.
  app.post(
    "/stickers/:roomId",
    (req, res, next) => {
      const room = rooms.get(req.params.roomId);
      const session = room?.uploader(req.get("x-upload-key"));
      if (!session) return res.status(403).json({ error: "You are not in this meeting." });
      if (!session.mayUpload()) return res.status(429).json({ error: "You are sending stickers too quickly. Try again in a moment." });
      Object.assign(res.locals, { room, session });
      next();
    },
    express.raw({ type: () => true, limit: config.limits.maxStickerBytes }),
    (req, res) => {
      const { room, session } = res.locals;
      const result = room.stickers.add(Buffer.isBuffer(req.body) ? req.body : null, session.uid);
      res.status(result.error ? 400 : 201).json(result);
    },
  );

  app.get("/stickers/:roomId/:id", (req, res, next) => {
    const sticker = rooms.get(req.params.roomId)?.stickers.get(req.params.id);
    if (!sticker) return next();
    res.set({ "Content-Type": sticker.type, "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, max-age=7200", "X-Robots-Tag": "noindex" });
    res.end(sticker.data);
  });

  if (fs.existsSync(DIST_DIR)) {
    // An invite link shows its own title in chats, and rooms stay out of search engines.
    const roomPage = fs
      .readFileSync(path.join(DIST_DIR, "index.html"), "utf8")
      .replace(/<title>.*?<\/title>/, "<title>CodeMeet meeting</title>")
      .replace(/(property="og:title" content=")[^"]*/, "$1Join a CodeMeet meeting")
      .replace(/<link rel="canonical"[^>]*>|<meta property="og:url"[^>]*>|<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")
      .replace(/<h1>.*?<\/h1>/, "")
      .replace(/<footer.*?<\/footer>/, "");
    // Hashed assets never change, so they can be cached for a year; index.html must always be revalidated.
    app.use(
      "/assets",
      express.static(path.join(DIST_DIR, "assets"), { immutable: true, maxAge: "1y", index: false, fallthrough: false }),
    );
    // One address per page, so search engines do not see duplicates.
    app.get(["/index.html", "/about.html"], (req, res) => res.redirect(301, req.path === "/index.html" ? "/" : "/about"));
    app.use(express.static(DIST_DIR, { index: false, maxAge: "1h" }));
    app.get(["/", "/about"], (req, res) => {
      res.set("Cache-Control", "no-cache").sendFile(path.join(DIST_DIR, req.path === "/" ? "index.html" : "about.html"));
    });
    app.get(/^\/room\/[a-z0-9]{6,32}\/?$/, (req, res) => {
      res.set({ "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" }).type("html").send(roomPage);
    });
  }

  app.use((req, res) => res.status(404).json({ error: "Not found" }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    const message = { 404: "Not found", 413: "The picture is too large." }[status];
    res.status(status).json({ error: message || (status < 500 ? "Invalid request" : "Internal server error") });
  });

  return app;
}
