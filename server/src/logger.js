// Minimal structured logger: one JSON line per event in production, readable lines in development.

import { config } from "./config.js";

function write(level, message, fields = {}) {
  if (config.isTest && level !== "error") return;
  if (config.isProduction) {
    const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...fields });
    (level === "error" ? console.error : console.log)(line);
    return;
  }
  const extra = Object.keys(fields).length ? ` ${JSON.stringify(fields)}` : "";
  (level === "error" ? console.error : console.log)(`[${level}] ${message}${extra}`);
}

export const logger = {
  info: (message, fields) => write("info", message, fields),
  warn: (message, fields) => write("warn", message, fields),
  error: (message, fields) => write("error", message, fields),
};
