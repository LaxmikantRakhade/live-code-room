// Test helpers: start the real server in a child process and drive it with socket.io-client.

import { spawn } from "node:child_process";
import { io } from "socket.io-client";
import * as Y from "yjs";

const SERVER_DIR = new URL("..", import.meta.url).pathname;

/** Starts the server on `port` with extra environment variables. */
export async function startServer(port, env = {}) {
  const proc = spawn(process.execPath, ["index.js"], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: "test",
      MAX_CONNECTIONS_PER_IP: "500",
      ROOM_CREATIONS_PER_IP_PER_HOUR: "1000",
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  proc.stderr.on("data", (d) => (stderr += d));
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) return { proc, url, stderr: () => stderr };
    } catch {
      /* not up yet */
    }
    if (proc.exitCode !== null) throw new Error(`server exited: ${stderr}`);
    await sleep(100);
  }
  throw new Error(`server did not start: ${stderr}`);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const sockets = new Set();

export function connect(url, options = {}) {
  return new Promise((resolve, reject) => {
    const s = io(url, { forceNew: true, transports: ["websocket"], reconnection: false, ...options });
    sockets.add(s);
    s.once("connect", () => resolve(s));
    s.once("connect_error", reject);
  });
}

export function closeAll() {
  for (const s of sockets) s.close();
  sockets.clear();
}

/** Emits an event and resolves with the acknowledgement. */
export const emit = (s, event, data) =>
  new Promise((resolve) => (data === undefined ? s.emit(event, resolve) : s.emit(event, data, resolve)));

/** Waits for `event` (optionally matching a predicate) for up to `timeout` ms. */
export const once = (s, event, match = () => true, timeout = 3000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      s.off(event, handler);
      reject(new Error(`event not received: ${event}`));
    }, timeout);
    const handler = (payload) => {
      if (!match(payload)) return;
      clearTimeout(timer);
      s.off(event, handler);
      resolve(payload);
    };
    s.on(event, handler);
  });

/** Resolves true if `event` arrives within `ms`, false otherwise. */
export const receives = (s, event, ms = 250) =>
  once(s, event, () => true, ms).then(
    () => true,
    () => false,
  );

let counter = 0;
const id = (prefix) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

/** A simulated browser: joins a room and keeps a Yjs document in sync, like the real client. */
export async function joinAs(url, roomId, name, { hostToken, clientKey = id("key"), tabId = id("tab"), lastCode } = {}) {
  const s = await connect(url);
  const res = await emit(s, "join-room", { roomId, name, clientKey, tabId, hostToken, lastCode });
  if (res.error) return { s, res, error: res.error, code: res.code };
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(res.yState), "remote");
  doc.on("update", (update, origin) => origin !== "remote" && s.emit("y-update", update));
  s.on("y-update", (update) => Y.applyUpdate(doc, new Uint8Array(update), "remote"));
  let users = res.users;
  s.on("users", (list) => (users = list));
  return {
    s,
    res,
    me: res.me,
    clientKey,
    tabId,
    doc,
    text: doc.getText("code"),
    get users() {
      return users;
    },
    find: (name) => users.find((u) => u.name === name),
  };
}

/** Creates a room and joins it as the host. */
export async function createRoomAsHost(url, name = "Host") {
  const s = await connect(url);
  const { roomId, hostToken } = await emit(s, "create-room");
  s.close();
  const host = await joinAs(url, roomId, name, { hostToken });
  return Object.assign(host, { roomId, hostToken });
}
