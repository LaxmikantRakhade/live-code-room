import { io } from "socket.io-client";
const URL = "http://localhost:3001", O = { extraHeaders: { origin: "http://localhost:5173" }, forceNew: true };
const mk = () => new Promise(r => { const s = io(URL, O); s.on("connect", () => r(s)); });
const emit = (s, ev, d) => new Promise(r => s.emit(ev, d, r));
const join = (s, name, key) => emit(s, "join-room", { roomId: "perm" + RUN, name, key });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => console.log(c ? "✅" : "❌", m);
const RUN = Date.now() % 100000;
const users = [];
const host = await mk(); const jh = await join(host, "Host", "key-host");
ok(jh.me.isHost && jh.me.canEdit && jh.me.canTalk, "Pehla banda host bana, edit + talk dono");
let last = []; host.on("users", u => last = u);
for (let i = 1; i <= 9; i++) { const s = await mk(); const j = await join(s, "U" + i, "key-" + i); users.push({ s, j }); }
await sleep(200);
ok(last.length === 10, "10 log room me");
ok(last.filter(u => u.canEdit).length === 5, `Sirf 5 editor (${last.filter(u => u.canEdit).map(u => u.name)})`);
ok(last.filter(u => u.canTalk).length === 5, "Sirf 5 baat kar sakte");
const extra = await mk(); const je = await join(extra, "Extra", "key-x"); ok(!!je.error, "11th ko mana: " + je.error);
// viewer cannot edit
const viewer = users[8].s; let got = null; host.on("code-change", c => got = c);
viewer.emit("code-change", "hacked"); await sleep(200); ok(got === null, "View-only user ka code change server ne roka");
// editor edits
users[0].s.emit("code-change", "hello"); await sleep(200); ok(got === "hello", "Editor ka code sabko gaya");
// non-host cannot change settings
const r1 = await emit(users[0].s, "settings", { maxEditors: 1 }); ok(!!r1.error, "Normal user settings nahi badal sakta");
// host gives edit to U9 when full -> error
const u9 = last.find(u => u.name === "U9");
const r2 = await emit(host, "set-perm", { id: u9.id, canEdit: true }); ok(!!r2.error, "Limit full: " + r2.error);
// remove edit from U1, give to U9
const u1 = last.find(u => u.name === "U1");
await emit(host, "set-perm", { id: u1.id, canEdit: false }); const r3 = await emit(host, "set-perm", { id: u9.id, canEdit: true });
await sleep(100); ok(r3.ok && last.find(u => u.name === "U9").canEdit && !last.find(u => u.name === "U1").canEdit, "Host ne U1 se edit hatake U9 ko diya");
// reduce editors to 2
await emit(host, "settings", { maxEditors: 2, maxSpeakers: 2 }); await sleep(100);
ok(last.filter(u => u.canEdit).length === 2 && last.filter(u => u.canTalk).length === 2, "Limit 2 ki to extra logo ki permission hati");
// call limit
const talker = users.find(x => last.find(u => u.id === x.s.id)?.canTalk && x.s.id !== host.id);
const c1 = await emit(host, "call-join"); const c2 = await emit(talker.s, "call-join");
const nontalker = users.find(x => !last.find(u => u.id === x.s.id)?.canTalk);
const c3 = await emit(nontalker.s, "call-join");
ok(!c1.error && !c2.error && c3.error, "Call: host + 1 andar, bina permission wale ko mana: " + c3.error);
// revoke talk -> force end
let forced = null; talker.s.on("call-force-end", r => forced = r);
await emit(host, "set-perm", { id: talker.s.id, canTalk: false }); await sleep(200);
ok(forced && !last.find(u => u.id === talker.s.id).inCall, "Talk permission hatayi to call se nikla: " + forced);
// kick + ban
const victim = users[3]; let kicked = false; victim.s.on("kicked", () => kicked = true);
await emit(host, "kick", { id: victim.s.id }); await sleep(200);
ok(kicked && !last.find(u => u.id === victim.s.id), "Kick: user hataya gaya");
const again = await join(await mk(), "U4", "key-4"); ok(!!again.error, "Hataya hua dobara nahi aa sakta: " + again.error);
// host reconnect keeps host
host.disconnect(); await sleep(200); const h2 = await mk(); const jh2 = await join(h2, "Host", "key-host");
ok(jh2.me.isHost, "Host refresh ke baad bhi host");
process.exit(0);
