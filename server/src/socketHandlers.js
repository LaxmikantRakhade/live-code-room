// Socket.IO event handlers. Every permission is checked here, on the server: the client UI only mirrors it.

import * as Y from "yjs";
import { config } from "./config.js";
import { KeyedCounter, socketLimiter } from "./rateLimit.js";
import { LANGUAGE_IDS, runCode } from "./runner.js";
import { Room, canCall, canControlTimer, canEdit, canRun, isHost, newRoomId, newSecret, ROLES, cleanProjectFiles, sanitize } from "./room.js";
import { logger } from "./logger.js";

const { limits } = config;
const LEAVE_MESSAGE_DELAY_MS = 4000;
const READ_BATCH_MS = 400;

const isBinary = (value) => value instanceof Uint8Array || Buffer.isBuffer(value);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Client IP. Proxy headers count only when TRUST_PROXY is set; the first X-Forwarded-For entry is client-controlled, so use the last. */
export function clientIp(handshake) {
  if (config.trustProxy) {
    const forwarded = String(handshake.headers["cf-connecting-ip"] || handshake.headers["x-forwarded-for"] || "").split(",").at(-1).trim();
    if (forwarded) return forwarded;
  }
  return handshake.address || "unknown";
}

/**
 * Registers all real-time handlers on `io`.
 * @param {import("socket.io").Server} io
 * @param {Map<string, Room>} rooms
 * @returns {{ rooms: Map<string, Room>, close: () => void }}
 */
export function attachSocketHandlers(io, rooms) {
  const closedRooms = new Map(); // id -> time, so a finished meeting cannot be reopened
  const connectionsPerIp = new KeyedCounter();
  const roomCreationsPerIp = new KeyedCounter();

  // ---------- room-level helpers ----------

  const broadcastUsers = (room) => io.to(room.id).emit("users", room.list());

  function systemMessage(room, text) {
    io.to(room.id).emit("chat", room.chat.addSystem(text));
  }

  /** Takes a user out of the voice call, e.g. after losing edit access. */
  function endCall(room, user, reason) {
    if (!user?.inCall) return;
    user.inCall = false;
    user.muted = false;
    io.to(room.id).emit("call-left", user.id);
    io.to(user.id).emit("call-ended", { reason });
  }

  function removeFromRoom(room, socketId, { announce }) {
    const { user, session } = room.removeUser(socketId);
    if (!user) return;
    if (user.inCall) io.to(room.id).emit("call-left", socketId);
    broadcastUsers(room);
    if (!announce) return;
    const tabId = session?.tabId;
    if (tabId) {
      // Wait a moment: a page refresh reconnects within this window and should not spam the chat.
      clearTimeout(room.pendingLeaves.get(tabId));
      room.pendingLeaves.set(
        tabId,
        setTimeout(() => {
          room.pendingLeaves.delete(tabId);
          if (rooms.get(room.id) === room) systemMessage(room, `${user.name} left the room`);
        }, LEAVE_MESSAGE_DELAY_MS),
      );
    } else {
      systemMessage(room, `${user.name} left the room`);
    }
  }

  /** Tells everyone about a new plan, or that the meeting is open. Guests then receive what was kept from them. */
  function sendSchedule(room) {
    const plan = room.schedule();
    for (const user of room.users.values()) {
      io.to(user.id).emit("schedule", plan.startsAt || isHost(user) ? plan : { ...plan, content: room.content() });
    }
    io.to(room.id).emit("timer", room.timerState());
  }

  /** Ends a room for everyone. */
  function closeRoom(room) {
    io.to(room.id).emit("room-closed");
    io.in(room.id).socketsLeave(room.id);
    room.users.clear();
    room.sessions.clear();
    room.destroy();
    rooms.delete(room.id);
    closedRooms.set(room.id, Date.now());
    logger.info("room closed", { roomId: room.id });
  }

  // Start planned meetings on time, announce the end, and close rooms after two hours.
  const scheduler = setInterval(() => {
    for (const room of rooms.values()) {
      if (room.startIfDue()) {
        sendSchedule(room);
        systemMessage(room, "The meeting has started");
      }
      const closing = room.closeNotice();
      if (closing === "closed") {
        closeRoom(room);
        continue;
      }
      if (closing === "warning") systemMessage(room, "This room closes in 5 minutes. Download your files if you need them.");
      const notice = room.timerNotice();
      if (notice === "warning" && !closing) systemMessage(room, "5 minutes left");
      if (notice === "ended") {
        io.to(room.id).emit("timer", room.timerState());
        systemMessage(room, "Time is up");
      }
    }
  }, 500);
  scheduler.unref();

  // Read receipts are sent in batches: with 55 people every message would otherwise cause thousands of events.
  const pendingReads = new Map(); // room -> { socketId: seq }
  const readFlush = setInterval(() => {
    for (const [room, reads] of pendingReads) io.to(room.id).emit("chat-read", reads);
    pendingReads.clear();
  }, READ_BATCH_MS);
  readFlush.unref();

  // Remove rooms that have been empty for a while, so memory stays bounded.
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [id, time] of closedRooms) if (now - time > 24 * 60 * 60 * 1000) closedRooms.delete(id);
    for (const [id, room] of rooms) {
      if (room.users.size === 0 && !room.startsAt && room.emptySince && now - room.emptySince > limits.emptyRoomTtlMs) {
        room.destroy();
        rooms.delete(id);
      }
    }
  }, 60_000);
  sweeper.unref();

  // Room creation quota resets every hour.
  const quotaReset = setInterval(() => roomCreationsPerIp.clear(), 60 * 60 * 1000);
  quotaReset.unref();

  // ---------- connection ----------

  io.on("connection", (socket) => {
    const ip = clientIp(socket.handshake);
    if (connectionsPerIp.get(ip) >= limits.maxConnectionsPerIp) {
      logger.warn("connection limit reached", { ip });
      socket.emit("fatal", { code: "TOO_MANY_CONNECTIONS", message: "Too many open connections from your network." });
      socket.disconnect(true);
      return;
    }
    connectionsPerIp.increment(ip);

    const allow = socketLimiter();
    let room = null; // the room this socket is in
    let running = false; // one program run at a time per socket

    const me = () => room?.users.get(socket.id);

    /**
     * Registers a handler with rate limiting and error isolation.
     * `ack` is the acknowledgement callback when the client provided one.
     */
    const on = (event, handler) => {
      socket.on(event, async (...args) => {
        const ack = typeof args.at(-1) === "function" ? args.pop() : null;
        const reply = (payload) => ack?.(payload);
        if (!allow(event)) {
          if (event === "y-update") {
            // Dropping a document update would leave this client out of sync. Disconnect instead:
            // the client reconnects and receives the full document again.
            logger.warn("y-update rate limit exceeded", { ip });
            socket.disconnect(true);
            return;
          }
          reply({ error: "You are doing that too often. Please slow down.", code: "RATE_LIMITED" });
          return;
        }
        try {
          await handler(args[0], reply, ack);
        } catch (err) {
          logger.error(`handler failed: ${event}`, { err: err?.stack || String(err) });
          reply({ error: "Something went wrong on the server." });
        }
      });
    };

    function leaveCurrentRoom({ announce }) {
      if (!room) return;
      const r = room;
      room = null;
      removeFromRoom(r, socket.id, { announce });
      socket.leave(r.id);
    }

    // ---------- rooms ----------

    on("create-room", (data, reply, ack) => {
      if (!ack) return;
      if (rooms.size >= limits.maxRooms) return reply({ error: "The server is at capacity. Please try again later." });
      if (roomCreationsPerIp.get(ip) >= limits.roomCreationsPerIpPerHour) {
        return reply({ error: "Too many rooms created from your network. Please try again later." });
      }
      let roomId = newRoomId();
      while (rooms.has(roomId)) roomId = newRoomId();
      const hostToken = newSecret();
      const created = new Room(roomId, { hostToken });
      if (isObject(data)) {
        created.title = sanitize.title(data.title);
        const planError = data.startsAt ? created.setSchedule(data) : created.setLength(data.minutes);
        if (planError) {
          created.destroy();
          return reply({ error: planError });
        }
      }
      roomCreationsPerIp.increment(ip);
      rooms.set(roomId, created);
      logger.info("room created", { roomId });
      reply({ roomId, hostToken });
    });

    on("join-room", (data, reply, ack) => {
      if (!ack || !isObject(data)) return reply({ error: "Invalid request." });
      const roomId = sanitize.roomId(data.roomId);
      const clientKey = sanitize.token(data.clientKey);
      const tabId = sanitize.token(data.tabId);
      const hostToken = sanitize.token(data.hostToken);
      if (!roomId) return reply({ error: "That room link is not valid.", code: "INVALID_ROOM" });
      if (!clientKey) return reply({ error: "Invalid request." });

      const ended = { error: "This meeting has ended.", code: "ROOM_CLOSED" };
      if (closedRooms.has(roomId)) return reply(ended);
      let target = rooms.get(roomId);
      if (!target) {
        // Rooms live in memory. After a server restart the host's browser still holds the host token,
        // so the host can reopen the room (with the code it last saw). Guests have to wait for the host.
        if (!hostToken) {
          return reply({ error: "This room does not exist or has expired. Ask the host to open it again.", code: "ROOM_NOT_FOUND" });
        }
        if (rooms.size >= limits.maxRooms) return reply({ error: "The server is at capacity. Please try again later." });
        target = new Room(roomId, { hostToken, seedCode: typeof data.lastCode === "string" ? data.lastCode : undefined, seedFiles: data.lastFiles });
        if (isObject(data.restore)) target.restore(data.restore);
        if (target.closeNotice() === "closed") {
          target.destroy();
          closedRooms.set(roomId, Date.now());
          return reply(ended);
        }
        rooms.set(roomId, target);
        logger.info("room restored by host", { roomId });
      }

      if (target.banned.has(clientKey)) return reply({ error: "The host has removed you from this room.", code: "BANNED" });

      const ownsRoom = !!hostToken && target.isHostToken(hostToken);
      if (target.settings.locked && !ownsRoom && !target.members.has(clientKey)) {
        return reply({ error: "The host has locked this room, so nobody new can join.", code: "ROOM_LOCKED" });
      }

      // A page refresh: the old socket of this tab may still be in the room. Replace it silently.
      let isRejoin = false;
      if (tabId && target.pendingLeaves.has(tabId)) {
        clearTimeout(target.pendingLeaves.get(tabId));
        target.pendingLeaves.delete(tabId);
        isRejoin = true;
      }
      for (const staleId of target.staleSocketsForTab(tabId, socket.id)) {
        removeFromRoom(target, staleId, { announce: false });
        io.sockets.sockets.get(staleId)?.leave(roomId);
        isRejoin = true;
      }

      if (room === target && target.users.has(socket.id)) {
        // Same socket joining the same room again (client retry): just resend the state.
        return reply({ ...target.snapshot(me()), uploadKey: target.sessions.get(socket.id).uploadKey });
      }
      leaveCurrentRoom({ announce: true });

      const joinAsHost = ownsRoom && !target.hostOnline();
      const role = target.roleFor(clientKey, joinAsHost);
      if (!role) return reply({ error: "This room is full.", code: "ROOM_FULL" });
      const user = target.addUser(socket.id, { name: sanitize.name(data.name), clientKey, tabId, role });
      room = target;
      socket.join(roomId);

      if (joinAsHost) {
        for (const u of target.enforceEditorLimit()) endCall(target, u, "The editor limit changed and you are now a viewer.");
      }

      reply({ ...target.snapshot(user), uploadKey: target.sessions.get(socket.id).uploadKey });
      broadcastUsers(target);
      io.to(roomId).emit("settings", target.settings);
      if (!isRejoin) systemMessage(target, `${user.name} joined the room`);
    });

    on("leave-room", () => leaveCurrentRoom({ announce: true }));

    // ---------- collaborative editing ----------

    const mayEdit = () => canEdit(me()) && room.isOpenTo(me());
    /** Sends to the others in the room; before a planned start nobody but the host may receive content. */
    const sendToOpen = (event, payload) => {
      if (!room.startsAt) socket.to(room.id).emit(event, payload);
    };

    on("y-update", (update) => {
      if (!mayEdit()) return;
      if (!isBinary(update) || update.length > limits.maxSocketPayloadBytes) return;
      room.docBytes += update.length;
      if (room.docBytes > limits.maxDocBytes) {
        socket.emit("notice", { text: "This room has reached its size limit, so changes are no longer saved. Download your files and create a new room." });
        return;
      }
      const before = room.code.length;
      try {
        Y.applyUpdate(room.doc, new Uint8Array(update), socket.id);
      } catch {
        return; // malformed update
      }
      sendToOpen("y-update", update);
      if (room.code.length > limits.maxDocChars && room.code.length > before) {
        socket.emit("notice", { text: `The code is very large (over ${limits.maxDocChars.toLocaleString("en-US")} characters).` });
      }
    });

    on("awareness", (update) => {
      if (!mayEdit()) return;
      if (!isBinary(update) || update.length > 16 * 1024) return;
      sendToOpen("awareness", update);
    });

    on("language-change", (language) => {
      if (!mayEdit() || !LANGUAGE_IDS.includes(language)) return;
      room.language = language;
      sendToOpen("language-change", language);
    });

    on("question", (text) => {
      if (!room || !isHost(me())) return;
      room.question = sanitize.text(text, limits.maxQuestionChars);
      socket.emit("question", room.question);
      sendToOpen("question", room.question);
    });

    // ---------- code execution ----------

    on("run", async (data, reply, ack) => {
      if (!ack) return;
      if (!room || !me()) return reply({ error: "You are not in a room." });
      if (!canRun(me())) return reply({ error: "Only the host and editors can run code." });
      if (!room.isOpenTo(me())) return reply({ error: "The meeting has not started yet." });
      if (!isObject(data) || !LANGUAGE_IDS.includes(data.language)) return reply({ error: "Unsupported language." });
      if (typeof data.code !== "string") return reply({ error: "Invalid code." });
      if (data.code.length > limits.maxCodeChars) {
        return reply({ error: `The code is too long (limit ${limits.maxCodeChars.toLocaleString("en-US")} characters).` });
      }
      if (running) return reply({ error: "Your previous run is still in progress." });

      const r = room;
      const files = cleanProjectFiles(data.files);
      const file = typeof data.file === "string" ? data.file.slice(0, 40) : "main";
      const by = me().name;
      running = true;
      sendToOpen("run-start", { by });
      try {
        const result = await runCode({ language: data.language, code: data.code, stdin: sanitize.text(data.stdin, limits.maxStdinChars), files });
        const output = { ...result, by, language: data.language, file };
        reply(output);
        if (rooms.get(r.id) === r && room === r) sendToOpen("run-output", output);
      } finally {
        running = false;
      }
    });

    // ---------- chat and timer ----------

    on("chat", (data) => {
      const user = me();
      const image = user && typeof data?.image === "string" ? room.stickers.send(data.image, user.uid) : null;
      const message = user && room.chat.send(user, data, image);
      if (message) io.to(room.id).emit("chat", message);
    });

    const sendUpdates = (messages) => {
      for (const message of messages) io.to(room.id).emit("chat-update", message);
    };

    on("chat-react", (data) => {
      const user = me();
      if (!user || !isObject(data)) return;
      const message = room.chat.react(user, data);
      if (message) sendUpdates([message]);
    });

    on("poll-vote", (data) => {
      const user = me();
      const message = user && isObject(data) && room.chat.vote(user, data);
      if (message) sendUpdates([message]);
    });

    on("poll-close", (data) => {
      const user = me();
      const message = user && isObject(data) && room.chat.closePoll(user, data, { isHost: isHost(user) });
      if (message) sendUpdates([message]);
    });

    on("chat-edit", (data) => {
      const user = me();
      if (user && isObject(data)) sendUpdates(room.chat.edit(user, data));
    });

    on("chat-delete", (data) => {
      const user = me();
      if (user && isObject(data)) sendUpdates(room.chat.remove(user, data, { isHost: isHost(user) }));
    });

    on("chat-read", (seq) => {
      const user = me();
      if (!user) return;
      const next = room.chat.readPosition(seq, user.readSeq);
      if (next === user.readSeq) return;
      user.readSeq = next;
      if (!pendingReads.has(room)) pendingReads.set(room, {});
      pendingReads.get(room)[user.id] = next;
    });

    on("typing", () => {
      const user = me();
      if (room && user) socket.to(room.id).emit("typing", user.name);
    });

    on("timer", (data) => {
      if (!room || !canControlTimer(me()) || !room.isOpenTo(me()) || !isObject(data)) return;
      if (data.action === "extend" && !isHost(me())) return;
      if (!room.timerAction(data.action, data.minutes)) return;
      if (data.action === "start" && room.startsAt) {
        room.open();
        sendSchedule(room);
        systemMessage(room, "The meeting has started");
        return;
      }
      io.to(room.id).emit("timer", room.timerState());
    });

    // ---------- voice call (WebRTC signalling only; audio flows peer to peer) ----------

    on("call-join", (_data, reply, ack) => {
      if (!ack) return;
      const user = me();
      if (!room || !user) return reply({ error: "You are not in a room." });
      if (!canCall(user)) return reply({ error: "Only the host and editors can join the call." });
      const peers = room.list().filter((u) => u.inCall && u.id !== socket.id).map((u) => u.id);
      const wasInCall = user.inCall;
      user.inCall = true;
      user.muted = false;
      reply({ peers });
      broadcastUsers(room);
      if (!wasInCall) systemMessage(room, `${user.name} joined the call`);
    });

    on("signal", (data) => {
      if (!room || !isObject(data) || typeof data.to !== "string" || !isObject(data.data)) return;
      const from = me();
      const target = room.users.get(data.to);
      if (!from?.inCall || !target?.inCall || !canCall(from) || !canCall(target)) return;
      const { sdp, candidate } = data.data;
      if (!isObject(sdp) && !isObject(candidate)) return;
      io.to(target.id).emit("signal", { from: socket.id, data: sdp ? { sdp } : { candidate } });
    });

    on("call-mute", (muted) => {
      const user = me();
      if (!room || !user?.inCall) return;
      user.muted = !!muted;
      broadcastUsers(room);
    });

    on("call-leave", () => {
      const user = me();
      if (!room || !user?.inCall) return;
      user.inCall = false;
      user.muted = false;
      socket.to(room.id).emit("call-left", socket.id);
      broadcastUsers(room);
      systemMessage(room, `${user.name} left the call`);
    });

    // ---------- host controls ----------

    const requireHost = (reply) => {
      if (room && isHost(me())) return room;
      reply({ error: "Only the host can do that." });
      return null;
    };

    on("settings", (data, reply) => {
      const r = requireHost(reply);
      if (!r || !isObject(data)) return;
      r.updateSettings(data);
      for (const u of r.enforceEditorLimit()) endCall(r, u, "The host lowered the editor limit. You are now a viewer.");
      broadcastUsers(r);
      io.to(r.id).emit("settings", r.settings);
      reply({ ok: true, settings: r.settings });
    });

    on("schedule", (data, reply) => {
      const r = requireHost(reply);
      if (!r || !isObject(data)) return;
      const error = r.setSchedule(data);
      if (error) return reply({ error });
      sendSchedule(r);
      reply({ ok: true });
    });

    on("set-role", (data, reply) => {
      const r = requireHost(reply);
      if (!r || !isObject(data)) return;
      const target = r.users.get(data.userId);
      const error = r.setRole(data.userId, data.role);
      if (error) return reply({ error });
      if (target?.role === ROLES.VIEWER) endCall(r, target, "The host made you a viewer, so you have left the call.");
      broadcastUsers(r);
      reply({ ok: true });
    });

    on("kick", (data, reply) => {
      const r = requireHost(reply);
      if (!r || !isObject(data)) return;
      const target = r.users.get(data.userId);
      if (!target) return reply({ error: "That person is no longer in the room." });
      if (isHost(target)) return reply({ error: "The host cannot be removed." });
      r.ban(target.id);
      removeFromRoom(r, target.id, { announce: false });
      const targetSocket = io.sockets.sockets.get(target.id);
      targetSocket?.leave(r.id);
      targetSocket?.emit("kicked");
      systemMessage(r, `The host removed ${target.name} from the room`);
      reply({ ok: true });
    });

    socket.on("disconnect", () => {
      connectionsPerIp.decrement(ip);
      leaveCurrentRoom({ announce: true });
    });
  });

  return {
    close() {
      clearInterval(sweeper);
      clearInterval(scheduler);
      clearInterval(readFlush);
      clearInterval(quotaReset);
      for (const room of rooms.values()) room.destroy();
      rooms.clear();
    },
  };
}
