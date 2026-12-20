// Live Code Interview Room: backend server
// Rooms, live code sync, chat aur timer sab yahan se chalta hai

import express from "express"; // HTTP server banane ke liye
import { createServer } from "http"; // Node ka built-in http module
import { Server } from "socket.io"; // real-time connection ke liye
import cors from "cors"; // dusre port (React app) se request allow karne ke liye
import path from "path"; // file ke raste (path) jodne ke liye
import { fileURLToPath } from "url"; // ES module me __dirname banane ke liye
import fs from "fs"; // check karne ke liye ki build folder hai ya nahi
import { runCode, LANGUAGE_IDS } from "./runner.js"; // code compile + run karne wala
import * as Y from "yjs"; // shared code (CRDT): do log ek saath type karein to bhi kuch na mite

const PORT = process.env.PORT || 3001; // server kis port pe chalega
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173"; // dev me React app ka address
const LIMITS = { people: 10, participants: 5 }; // sabse badi limit: 10 log room me, 5 participant (code edit + call me baat)
const MAX_CODE = 100_000; // code ki max length (100 KB), bada code block
const MAX_MSG = 500; // chat message ki max length
const MAX_HISTORY = 100; // chat ke kitne purane message yaad rakhne hain

const app = express(); // express app banaya
app.use(cors({ origin: CLIENT_URL })); // dev me React app ko allow kiya

app.get("/health", (req, res) => res.json({ ok: true, rooms: rooms.size })); // server zinda hai ya nahi

// Call ke liye STUN/TURN list. STUN se apna public address milta hai; strict network (office, college, kuch mobile data)
// pe seedha connect nahi hota, tab TURN server awaaz relay karta hai. TURN ho to env me daalo: TURN_URL, TURN_USERNAME, TURN_CREDENTIAL
app.get("/ice", (req, res) => {
  const iceServers = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
  if (process.env.TURN_URL) iceServers.push({ urls: process.env.TURN_URL.split(","), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  res.json({ iceServers });
});

// production me React ka build (client/dist) yahi server dikhayega, ek hi link pe sab
const __dirname = path.dirname(fileURLToPath(import.meta.url)); // is file ka folder
const DIST = path.join(__dirname, "../client/dist"); // React build ka folder
if (process.env.NODE_ENV === "production" && fs.existsSync(DIST)) { // sirf production me (dev me Vite khud dikhata hai)
  app.use(express.static(DIST)); // js, css files bhejo
  app.get(/^\/(?!socket\.io|ice|health).*/, (req, res) => res.sendFile(path.join(DIST, "index.html"))); // /room/abc jaise link pe bhi React khule
}

const httpServer = createServer(app); // express ko http server me lapeta
const io = new Server(httpServer, { cors: { origin: CLIENT_URL } }); // socket server

// ---------- Rooms ka data (memory me) ----------
const rooms = new Map(); // roomId -> room ka data

const STARTER_CODE = `// Live Code Interview Room me swagat hai 👋
// Dono log yahan saath me code likh sakte ho.
// "Run" dabao, output neeche dikhega.

function twoSum(nums, target) {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need), i];
    seen.set(nums[i], i);
  }
  return [];
}

console.log(twoSum([2, 7, 11, 15], 9)); // [0, 1]
`;

function getRoom(roomId, seed) { // room ho to do, nahi to naya banao (seed = server restart ke baad client ka purana code)
  if (!rooms.has(roomId)) {
    const ydoc = new Y.Doc(); // room ka shared code document
    ydoc.getText("code").insert(0, typeof seed === "string" && seed.trim() && seed.length <= MAX_CODE ? seed : STARTER_CODE);
    rooms.set(roomId, {
      ydoc, // editor ka code (Yjs)
      question: "", // interview ka sawaal (host likhta hai)
      language: "javascript", // editor ki language
      users: new Map(), // socketId -> { id, name, color, isHost, participant, canEdit, canTalk, inCall, listenOnly, muted }
      keys: new Map(), // socketId -> browser ki pehchaan (key), refresh ke baad bhi wahi
      tabs: new Map(), // socketId -> tab ki pehchaan (refresh pe wahi rehti, naye tab me nayi)
      leaving: new Map(), // tab -> timer: "gaye" message 4 sec ruk ke, refresh ho to message hi nahi
      hostToken: null, // room banane wale (host) ka secret token (sirf uske browser me)
      perms: new Map(), // key -> participant hai ya nahi (refresh ke baad yaad rahe)
      banned: new Set(), // host ne jinhe hata diya (key)
      settings: { maxPeople: LIMITS.people, maxParticipants: LIMITS.participants, viewersCanListen: true }, // host badal sakta hai
      messages: [], // chat history
      timer: { duration: 45 * 60, remaining: 45 * 60, running: false, endsAt: null }, // timer seconds me
      emptySince: null, // kab khaali hua (purane rooms saaf karne ke liye)
    });
  }
  return rooms.get(roomId);
}

const COLORS = ["#60a5fa", "#f472b6", "#34d399", "#fbbf24", "#a78bfa", "#fb923c", "#22d3ee", "#f87171", "#a3e635", "#e879f9"]; // har user ka alag rang (10)
const cleanId = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 32); // room id saaf karo
const cleanName = (s) => String(s || "").trim().slice(0, 24) || "Guest"; // naam saaf karo
const cleanKey = (s) => String(s || "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64); // browser key saaf karo
const userList = (room) => [...room.users.values()]; // users ka array
const count = (room, field) => userList(room).filter((u) => u[field]).length; // kitne logo ke paas ye permission hai

function sendUsers(roomId) { // sabko nayi user list + settings
  const room = rooms.get(roomId);
  if (!room) return;
  io.to(roomId).emit("users", userList(room));
  io.to(roomId).emit("settings", room.settings);
}

function setParticipant(user, value) { // participant = code edit + call me baat; viewer = sirf dekhna (aur shayad sunna)
  user.participant = value;
  user.canEdit = value;
  user.canTalk = value;
}

function savePerm(room, user) { // permission yaad rakho (refresh ke baad bhi)
  const key = room.keys.get(user.id);
  if (key) room.perms.set(key, user.participant);
}

function endCall(roomId, user, reason) { // kisi ko call se nikalo (permission gayi ya limit kam hui)
  if (!user?.inCall) return;
  user.inCall = false; user.muted = false; user.listenOnly = false;
  io.to(roomId).emit("call-left", user.id); // baaki log iska connection band karein
  io.to(user.id).emit("call-force-end", reason); // usko batao
}

function enforceLimits(roomId) { // limit se zyada participant hain to baad me aane walo ko viewer banao
  const room = rooms.get(roomId);
  const { maxParticipants, viewersCanListen } = room.settings;
  for (const u of userList(room).filter((x) => !x.isHost).reverse()) { // host ko chhod ke, naye pehle
    if (u.participant && count(room, "participant") > maxParticipants) {
      setParticipant(u, false);
      endCall(roomId, u, "Host ne participant limit kam ki, ab aap viewer ho");
      savePerm(room, u);
    }
  }
  for (const u of userList(room)) { // viewers sun nahi sakte to unhe call se nikalo
    if (u.listenOnly && !viewersCanListen) endCall(roomId, u, "Host ne viewers ka call sunna band kiya");
  }
}

function timerState(t) { // timer ka abhi ka haal (client ko bhejne ke liye)
  const remaining = t.running ? Math.max(0, Math.round((t.endsAt - Date.now()) / 1000)) : t.remaining;
  return { duration: t.duration, remaining, running: t.running && remaining > 0 };
}

// ---------- Socket events ----------
io.on("connection", (socket) => {
  let roomId = null; // ye user kis room me hai

  // room join karna: { roomId, name } bhejo, jawab me poora room ka haal milega
  socket.on("join-room", (data, reply) => {
    if (typeof reply !== "function") return; // jawab dene ka function zaroori
    const id = cleanId(data?.roomId);
    if (!id) return reply({ error: "Room id galat hai" });
    const room = getRoom(id, data?.lastCode);
    const key = cleanKey(data?.key) || socket.id; // browser ki pehchaan
    const tab = cleanKey(data?.tab); // tab ki pehchaan
    if (roomId) leave(); // pehle kisi aur room me tha to wahan se niklo
    if (room.banned.has(key)) return reply({ error: "Host ne aapko is room se hata diya hai" });

    // REFRESH: isi tab ka purana connection abhi bhi room me hai? Use hata do, warna count badhta hai
    let rejoin = false;
    if (tab && room.leaving.has(tab)) { clearTimeout(room.leaving.get(tab)); room.leaving.delete(tab); rejoin = true; } // abhi abhi gaya tha = refresh
    for (const [sid, t] of room.tabs) {
      if (tab && t === tab && sid !== socket.id) {
        removeUser(id, sid, false); // purana connection hatao (bina "gaye" message)
        io.sockets.sockets.get(sid)?.leave(id);
        rejoin = true;
      }
    }

    if (room.users.size >= room.settings.maxPeople) return reply({ error: `Room full hai (max ${room.settings.maxPeople} log, host ne set kiya)` });

    // HOST: sirf wahi jiske browser me "Naya room banao" wala token hai
    const token = cleanKey(data?.hostToken);
    if (token && !room.hostToken) room.hostToken = token; // pehli baar (ya server restart ke baad) token wala aaya
    const hostOnline = userList(room).some((u) => u.isHost); // host pehle se kisi aur tab me hai?
    const isHost = !!token && token === room.hostToken && !hostOnline; // ek waqt me ek hi host tab
    const saved = room.perms.get(key); // pehle aaya tha to purani permission
    const used = new Set(userList(room).map((u) => u.color)); // jo rang already liye hue hain
    const user = {
      id: socket.id, name: cleanName(data?.name), color: COLORS.find((c) => !used.has(c)) || COLORS[0],
      isHost, // host = settings badal sakta hai
      inCall: false, listenOnly: false, muted: false, // inCall = voice call me hai, listenOnly = sirf sun raha
    };
    const wants = isHost || saved !== false; // host hamesha participant; baaki ko jagah ho to
    setParticipant(user, isHost || (wants && count(room, "participant") < room.settings.maxParticipants));

    roomId = id;
    room.users.set(socket.id, user); // user ko room me daala
    room.keys.set(socket.id, key);
    if (tab) room.tabs.set(socket.id, tab);
    if (isHost) enforceLimits(id); // host ne refresh kiya to limit se bahar wale theek karo
    savePerm(room, user);
    room.emptySince = null;
    socket.join(id); // socket.io ka room join kiya (isi room ko message jayega)

    reply({ yState: Y.encodeStateAsUpdate(room.ydoc), question: room.question, language: room.language, users: userList(room), messages: room.messages, timer: timerState(room.timer), settings: room.settings, me: user, limits: LIMITS });
    sendUsers(id); // sabko nayi list
    if (!rejoin) systemMessage(id, `${user.name} room me aaye`); // refresh pe message nahi
  });

  // code badla (Yjs update = sirf badlaav, poora code nahi): server ke doc me lagao, baaki sabko bhejo
  socket.on("y-update", (update) => {
    const room = roomId && rooms.get(roomId);
    if (!room?.users.get(socket.id)?.canEdit) return; // edit ki permission nahi
    if (!(update instanceof Uint8Array || Buffer.isBuffer(update)) || update.length > 200_000) return; // galat ya bahut bada
    try {
      Y.applyUpdate(room.ydoc, new Uint8Array(update)); // server ka copy updated (late join wale ko milega)
    } catch { return; } // kharab data
    if (room.ydoc.getText("code").length > MAX_CODE) return; // bahut bada code
    socket.to(roomId).emit("y-update", update); // khud ko chhod ke sabko
  });

  // cursor / selection (awareness): bas aage bhejo
  socket.on("awareness", (update) => {
    if (!roomId || !rooms.get(roomId)?.users.get(socket.id)) return;
    if (!(update instanceof Uint8Array || Buffer.isBuffer(update)) || update.length > 10_000) return;
    socket.to(roomId).emit("awareness", update);
  });

  // interview ka sawaal: sirf host likh sakta
  socket.on("question", (text) => {
    const room = roomId && rooms.get(roomId);
    if (!room?.users.get(socket.id)?.isHost) return;
    room.question = String(text ?? "").slice(0, 5000);
    io.to(roomId).emit("question", room.question);
  });

  // language badli
  socket.on("language-change", (language) => {
    const room = roomId && rooms.get(roomId);
    if (!room || !LANGUAGE_IDS.includes(language)) return;
    if (!room.users.get(socket.id)?.canEdit) return; // sirf editor language badal sakta
    room.language = language;
    socket.to(roomId).emit("language-change", language);
  });

  // Run: server pe code chalao, result sabko dikhao
  let running = false; // ek user ek waqt me ek hi run
  socket.on("run", async ({ language, code, stdin } = {}, reply) => {
    const room = roomId && rooms.get(roomId);
    if (!room?.users.get(socket.id) || typeof reply !== "function") return;
    if (running) return reply({ lines: [{ type: "error", text: "Pichla run abhi chal raha hai" }], ms: 0 });
    if (typeof code !== "string" || code.length > MAX_CODE) return reply({ lines: [{ type: "error", text: "Code bahut bada hai" }], ms: 0 });
    const user = room.users.get(socket.id);
    running = true;
    socket.to(roomId).emit("run-start", { by: user?.name }); // baaki logo ko "Running..." dikhe
    const result = await runCode({ language, code, stdin: String(stdin ?? "").slice(0, 10_000) });
    running = false;
    const out = { ...result, by: user?.name, language };
    reply(out); // run karne wale ko
    if (roomId) socket.to(roomId).emit("run-output", out); // baaki sabko bhi
  });

  // chat message
  socket.on("chat", (text) => {
    const room = roomId && rooms.get(roomId);
    const msg = String(text || "").trim().slice(0, MAX_MSG);
    const user = room?.users.get(socket.id);
    if (!user || !msg) return; // room me nahi (ya hata diya gaya) to kuch nahi
    pushMessage(roomId, { from: socket.id, name: user.name, color: user.color, text: msg });
  });

  // typing indicator: "X likh raha hai..."
  socket.on("typing", () => {
    const room = roomId && rooms.get(roomId);
    const name = room?.users.get(socket.id)?.name;
    if (name) socket.to(roomId).emit("typing", name);
  });

  // timer control: start / pause / reset / set (minutes)
  socket.on("timer", ({ action, minutes } = {}) => {
    const room = roomId && rooms.get(roomId);
    if (!room?.users.get(socket.id)?.participant) return; // viewer timer nahi chala sakta
    const t = room.timer;
    const now = timerState(t).remaining; // abhi kitna bacha
    if (action === "start" && !t.running && now > 0) { t.running = true; t.endsAt = Date.now() + now * 1000; }
    else if (action === "pause" && t.running) { t.running = false; t.remaining = now; t.endsAt = null; }
    else if (action === "reset") { t.running = false; t.remaining = t.duration; t.endsAt = null; }
    else if (action === "set" && [15, 30, 45, 60, 90].includes(minutes)) { t.duration = minutes * 60; t.remaining = t.duration; t.running = false; t.endsAt = null; }
    else return;
    io.to(roomId).emit("timer", timerState(t)); // sabko naya timer
  });

  function leave() { // user ko room se nikalo
    if (!roomId) return;
    removeUser(roomId, socket.id, true);
    socket.leave(roomId);
    roomId = null;
  }

  // ---------- Voice call (WebRTC signaling) ----------
  // Awaaz seedha browser se browser jaati hai (peer-to-peer). Server sirf "signal" (offer/answer/ICE) ek user se dusre tak pahunchata hai.

  socket.on("call-join", (reply) => { // user call me aaya
    const room = roomId && rooms.get(roomId);
    const me = room?.users.get(socket.id);
    if (!me || typeof reply !== "function") return;
    const listenOnly = !me.participant; // viewer = sirf sun sakta
    if (listenOnly && !room.settings.viewersCanListen) return reply({ error: "Host ne viewers ko call sunne ki permission nahi di" });
    const inCall = userList(room).filter((u) => u.inCall && u.id !== socket.id);
    // speaker sabse judta hai; listener sirf speakers se (listener-listener me kuch bolna hi nahi)
    const peers = (listenOnly ? inCall.filter((u) => !u.listenOnly) : inCall).map((u) => u.id);
    me.inCall = true; me.muted = false; me.listenOnly = listenOnly;
    reply({ peers, listenOnly }); // naya user in sabko offer bhejega
    io.to(roomId).emit("users", userList(room));
    systemMessage(roomId, listenOnly ? `🎧 ${me.name} call sun rahe hain` : `📞 ${me.name} call me aaye`);
  });

  socket.on("signal", ({ to, data } = {}) => { // offer / answer / ICE candidate aage bhejo
    const room = roomId && rooms.get(roomId);
    const from = room?.users.get(socket.id), target = room?.users.get(to);
    if (!from?.inCall || !target?.inCall || (from.listenOnly && target.listenOnly)) return; // dono call me, aur dono listener nahi
    io.to(to).emit("signal", { from: socket.id, data });
  });

  socket.on("call-mute", (muted) => { // mic on/off sabko dikhe
    const room = roomId && rooms.get(roomId);
    const me = room?.users.get(socket.id);
    if (!me?.inCall || me.listenOnly) return;
    me.muted = !!muted;
    io.to(roomId).emit("users", userList(room));
  });

  function leaveCall() { // call se nikla
    const room = roomId && rooms.get(roomId);
    const me = room?.users.get(socket.id);
    if (!me?.inCall) return;
    me.inCall = false; me.muted = false; me.listenOnly = false;
    socket.to(roomId).emit("call-left", socket.id); // baaki log is user ka connection band karein
    io.to(roomId).emit("users", userList(room));
    systemMessage(roomId, `📴 ${me.name} call se gaye`);
  }
  socket.on("call-leave", leaveCall);

  // ---------- Host controls (sirf room banane wala) ----------
  function hostRoom(reply) { // check: kya ye user host hai?
    const room = roomId && rooms.get(roomId);
    if (room?.users.get(socket.id)?.isHost) return room;
    if (typeof reply === "function") reply({ error: "Ye sirf host kar sakta hai" });
    return null;
  }

  socket.on("settings", (data = {}, reply) => { // limits badlo
    const room = hostRoom(reply);
    if (!room) return;
    const clamp = (v, min, max, old) => (Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : old); // range ke andar rakho
    const st = room.settings;
    st.maxPeople = clamp(data.maxPeople, 2, LIMITS.people, st.maxPeople);
    st.maxParticipants = clamp(data.maxParticipants, 1, LIMITS.participants, st.maxParticipants);
    if (typeof data.viewersCanListen === "boolean") st.viewersCanListen = data.viewersCanListen; // viewers call sun sakte?
    enforceLimits(roomId); // limit kam hui to extra logo ki permission hatao
    sendUsers(roomId);
    if (typeof reply === "function") reply({ ok: true, settings: st });
  });

  socket.on("set-perm", ({ id, participant } = {}, reply) => { // kisi ko participant / viewer banao
    const room = hostRoom(reply);
    const u = room?.users.get(id);
    if (!u || typeof participant !== "boolean") return;
    const fail = (msg) => typeof reply === "function" && reply({ error: msg });
    if (u.isHost) return fail("Host hamesha participant rehta hai");
    if (participant === u.participant) return typeof reply === "function" && reply({ ok: true });
    if (participant && count(room, "participant") >= room.settings.maxParticipants) return fail(`Participant limit poori hai (${room.settings.maxParticipants}). Pehle kisi ko viewer banao.`);
    setParticipant(u, participant);
    if (u.inCall) endCall(roomId, u, participant ? "Aap participant bane, call dobara join karo (ab bol bhi sakte ho)" : "Host ne aapko viewer banaya");
    savePerm(room, u);
    sendUsers(roomId);
    if (typeof reply === "function") reply({ ok: true });
  });

  socket.on("kick", ({ id } = {}, reply) => { // kisi ko room se hatao
    const room = hostRoom(reply);
    const u = room?.users.get(id);
    if (!u || u.isHost) return;
    const key = room.keys.get(id);
    if (key) room.banned.add(key); // dobara join na kar sake
    removeUser(roomId, id, false); // room se nikala
    const target = io.sockets.sockets.get(id);
    target?.leave(roomId); // ab is room ke message nahi milenge
    target?.emit("kicked"); // usko batao
    systemMessage(roomId, `🚫 Host ne ${u.name} ko room se hata diya`);
    if (typeof reply === "function") reply({ ok: true });
  });

  socket.on("leave-room", leave); // user ne "Leave" dabaya ya page badla
  socket.on("disconnect", leave); // tab band / net gaya
});

function removeUser(roomId, sid, announce) { // user ko room ke data se hatao
  const room = rooms.get(roomId);
  const user = room?.users.get(sid);
  if (!user) return;
  if (user.inCall) io.to(roomId).emit("call-left", sid); // call me tha to sabko batao
  const tab = room.tabs.get(sid);
  room.users.delete(sid);
  room.keys.delete(sid);
  room.tabs.delete(sid);
  sendUsers(roomId);
  if (announce && tab) { // 4 sec ruko: refresh hai to wapas aa jayega, message ki zarurat nahi
    room.leaving.set(tab, setTimeout(() => { room.leaving.delete(tab); systemMessage(roomId, `${user.name} room se gaye`); }, 4000));
  } else if (announce) systemMessage(roomId, `${user.name} room se gaye`);
  if (room.users.size === 0) room.emptySince = Date.now(); // khaali hua
}

function pushMessage(roomId, m) { // chat me message jodo aur sabko bhejo
  const room = rooms.get(roomId);
  const msg = { id: Date.now() + Math.random(), time: Date.now(), ...m };
  room.messages.push(msg);
  if (room.messages.length > MAX_HISTORY) room.messages.shift(); // purane hatao
  io.to(roomId).emit("chat", msg);
}
const systemMessage = (roomId, text) => pushMessage(roomId, { system: true, text }); // "X aaye/gaye" wale message

// har 10 minute me: jo room 1 ghante se khaali hai, use hatao (memory bachane ke liye)
setInterval(() => {
  for (const [id, room] of rooms) if (room.emptySince && Date.now() - room.emptySince > 60 * 60 * 1000) rooms.delete(id);
}, 10 * 60 * 1000);

// kisi ek event me bug aaye to poora server band na ho (sabke rooms bache rahein)
process.on("uncaughtException", (err) => console.error("Error (server chalta rahega):", err));
process.on("unhandledRejection", (err) => console.error("Promise error (server chalta rahega):", err));

httpServer.listen(PORT, () => console.log(`Server chal raha hai: http://localhost:${PORT}`));
