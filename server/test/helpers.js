// Test helpers: test ke liye alag port pe server chalao, nakli users banao
import { spawn } from "child_process";
import { io } from "socket.io-client";
import * as Y from "yjs";

export const PORT = 4555;
const SERVER = `http://localhost:${PORT}`;

export async function startServer() { // server ko alag process me chalao
  const proc = spawn(process.execPath, ["index.js"], { cwd: new URL("..", import.meta.url).pathname, env: { ...process.env, PORT: String(PORT), NODE_ENV: "test" } });
  await new Promise((resolve, reject) => {
    proc.stdout.on("data", (d) => String(d).includes("chal raha") && resolve());
    proc.on("exit", (c) => reject(new Error("server band hua: " + c)));
  });
  return proc;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const sockets = []; // sab sockets yaad rakho, test fail ho tab bhi band kar sakein
export const connect = () => new Promise((r) => { const s = io(SERVER, { forceNew: true, transports: ["websocket"] }); sockets.push(s); s.on("connect", () => r(s)); });
export const closeAll = () => sockets.forEach((s) => s.close());
export const emit = (s, ev, data) => new Promise((r) => (data === undefined ? s.emit(ev, r) : s.emit(ev, data, r)));
// event ka wait karo (optional filter), 3s me na aaye to fail
export const once = (s, ev, match = () => true) => new Promise((resolve, reject) => {
  const t = setTimeout(() => { s.off(ev, h); reject(new Error("event nahi aaya: " + ev)); }, 3000);
  const h = (d) => { if (match(d)) { clearTimeout(t); s.off(ev, h); resolve(d); } };
  s.on(ev, h);
});

let n = 0;
export const newRoom = () => `t${Date.now() % 1e6}${n++}`; // har test ka alag room

// ek nakli user: join karo aur uska Yjs doc rakho (jaise browser rakhta hai)
export async function user(roomId, name, opts = {}) {
  const s = await connect();
  const res = await emit(s, "join-room", { roomId, name, key: opts.key || "k-" + name, tab: opts.tab || "t-" + name, hostToken: opts.hostToken });
  if (res.error) return { s, res, error: res.error };
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(res.yState), "remote");
  doc.on("update", (u, origin) => origin !== "remote" && s.emit("y-update", u));
  s.on("y-update", (u) => Y.applyUpdate(doc, new Uint8Array(u), "remote"));
  let users = res.users;
  s.on("users", (u) => (users = u));
  return { s, res, doc, text: doc.getText("code"), get users() { return users; } };
}
