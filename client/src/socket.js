// A single Socket.IO connection shared by the whole app.
import { io } from "socket.io-client";

// Same origin: in development Vite proxies /socket.io to the server; in production the server serves the app.
export const socket = io({ transports: ["websocket", "polling"] });

// If the server refused us for good (e.g. too many connections), do not keep reconnecting.
let fatal = false;
socket.on("fatal", () => {
  fatal = true;
});
// Socket.IO does not reconnect automatically after a server-side disconnect; reconnect unless it was fatal.
socket.on("disconnect", (reason) => {
  if (reason === "io server disconnect" && !fatal) setTimeout(() => socket.connect(), 1000);
});

function storedId(storage, key) {
  try {
    let value = storage.getItem(key);
    if (!value) {
      value = crypto.randomUUID();
      storage.setItem(key, value);
    }
    return value;
  } catch {
    return crypto.randomUUID(); // storage disabled (private mode): a fresh id per page load
  }
}

/** Identifies this browser across reloads, so roles assigned by the host survive a refresh. */
export const clientKey = storedId(localStorage, "lcr-client-key");
/** Identifies this tab: survives a refresh, differs between tabs. Used to replace the old socket on refresh. */
export const tabId = storedId(sessionStorage, "lcr-tab-id");

export const storage = {
  get(key) {
    try {
      return localStorage.getItem(key) || "";
    } catch {
      return "";
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage disabled or full */
    }
  },
  keys(prefix) {
    try {
      return Object.keys(localStorage).filter((key) => key.startsWith(prefix));
    } catch {
      return [];
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* storage disabled */
    }
  },
};

export const hostTokenKey = (roomId) => `lcr-host-token-${roomId}`;
export const ROOM_ID_PATTERN = /^[a-z0-9]{6,32}$/;

/** Emits an event and resolves with the server's acknowledgement, or an error after `timeout` ms. */
export function request(event, data, timeout = 10_000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ error: "The server did not respond. Check your connection and try again." }), timeout);
    const done = (res) => {
      clearTimeout(timer);
      resolve(res || {});
    };
    if (data === undefined) socket.emit(event, done);
    else socket.emit(event, data, done);
  });
}
