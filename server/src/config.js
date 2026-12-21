// Runtime configuration. Every value can be overridden with an environment variable.

const int = (name, fallback) => {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

const list = (name) =>
  (process.env[name] || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const config = Object.freeze({
  port: int("PORT", 3001),
  isProduction: process.env.NODE_ENV === "production",
  isTest: process.env.NODE_ENV === "test",

  // Browser origins allowed to open a Socket.IO connection. Empty means "same host as the request".
  allowedOrigins: list("ALLOWED_ORIGINS"),
  // Set when running behind a reverse proxy (Render, Fly, Nginx) so client IPs come from X-Forwarded-For.
  trustProxy: process.env.TRUST_PROXY === "1" || process.env.TRUST_PROXY === "true",

  // Optional TURN relay for voice calls on restrictive networks.
  turn: process.env.TURN_URL
    ? { urls: list("TURN_URL"), username: process.env.TURN_USERNAME || "", credential: process.env.TURN_CREDENTIAL || "" }
    : null,

  limits: Object.freeze({
    maxRooms: int("MAX_ROOMS", 500),
    maxEditorsPerRoom: 5, // including the host
    maxViewersPerRoom: 50,
    maxScheduleAheadMs: 7 * 24 * 60 * 60 * 1000,
    maxConnectionsPerIp: int("MAX_CONNECTIONS_PER_IP", 100),
    roomCreationsPerIpPerHour: int("ROOM_CREATIONS_PER_IP_PER_HOUR", 30),
    maxCodeChars: 100_000,
    maxDocChars: 250_000,
    maxStdinChars: 10_000,
    maxQuestionChars: 5_000,
    maxChatChars: 1_000,
    maxNameChars: 24,
    chatHistory: 200,
    maxSocketPayloadBytes: 1.5 * 1024 * 1024,
    maxProjectFiles: 10,
    maxProjectChars: 250_000,
    maxDocBytes: 6 * 1024 * 1024, // all editing history of a room
    maxStickerBytes: 300 * 1024,
    maxRoomStickerBytes: 6 * 1024 * 1024,
    maxTotalStickerBytes: 60 * 1024 * 1024,
    maxTitleChars: 60,
    maxRoomMs: int("MAX_ROOM_SECONDS", 2 * 60 * 60) * 1000,
    emptyRoomTtlMs: 60 * 60 * 1000,
  }),

  runner: Object.freeze({
    runTimeoutMs: int("RUN_TIMEOUT_MS", 5_000),
    compileTimeoutMs: int("COMPILE_TIMEOUT_MS", 15_000),
    maxOutputBytes: 64 * 1024,
    maxParallel: int("RUNNER_MAX_PARALLEL", 2),
    // First numeric user id for submitted programs. Only used when the server itself runs as root (see Dockerfile).
    uid: int("RUNNER_UID", 0) || null,
    // Program that applies the system call filter before starting another one (server/sandbox/sandbox.c).
    filter: process.env.RUNNER_FILTER || null,
  }),
});
