// Room state and the rules that govern it. Pure data + logic, no networking, so it is easy to test.

import crypto from "node:crypto";
import * as Y from "yjs";
import { ChatLog } from "./chat.js";
import { config } from "./config.js";
import { LANGUAGE_IDS } from "./runner.js";

const { limits } = config;

export const ROLES = Object.freeze({ HOST: "host", EDITOR: "editor", VIEWER: "viewer" });
export const MEETING_MINUTES = Object.freeze([30, 60, 90, 120]);
const EXTEND_MINUTES = 30;
const WARNING_SECONDS = 5 * 60;
const validMinutes = (minutes) => MEETING_MINUTES.includes(minutes);

const COLORS = ["#60a5fa", "#f472b6", "#34d399", "#fbbf24", "#a78bfa", "#fb923c", "#22d3ee", "#f87171", "#a3e635", "#e879f9"];

export const STARTER_CODE = `// Welcome to Live Code Room.
// Everyone with edit access can type here at the same time.
// Press Run (Ctrl/Cmd + Enter) to execute the code; the output is shared with the room.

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

// ---------- input sanitising ----------

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;

export const sanitize = {
  roomId: (value) => (typeof value === "string" && /^[a-z0-9]{6,32}$/.test(value) ? value : null),
  /** Opaque client identifiers (browser key, tab id, host token). */
  token: (value) => (typeof value === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(value) ? value : null),
  name: (value) => {
    const name = String(value ?? "").replace(CONTROL_CHARS, "").replace(/\s+/g, " ").trim().slice(0, limits.maxNameChars);
    return name || "Guest";
  },
  text: (value, max) => String(value ?? "").replace(/\r\n/g, "\n").slice(0, max),
};

export const newRoomId = () => {
  // 10 characters from [a-z0-9]: about 51 bits of entropy, not guessable by enumeration.
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.randomBytes(10);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
};

export const newSecret = () => crypto.randomBytes(24).toString("base64url");

const hash = (value) => crypto.createHash("sha256").update(value).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(a, b);

// ---------- Room ----------

const EMPTY_DOC = Y.encodeStateAsUpdate(new Y.Doc());

export class Room {
  /**
   * @param {string} id
   * @param {{ hostToken: string, seedCode?: string }} options
   */
  constructor(id, { hostToken, seedCode }) {
    this.id = id;
    this.hostTokenHash = hash(hostToken);
    this.doc = new Y.Doc();
    const seed = typeof seedCode === "string" && seedCode.trim() && seedCode.length <= limits.maxCodeChars ? seedCode : STARTER_CODE;
    this.doc.getText("code").insert(0, seed);

    this.question = "";
    this.language = "javascript";
    this.chat = new ChatLog();
    this.timer = { duration: 60 * 60, remaining: 60 * 60, running: false, endsAt: null, warned: false };
    this.settings = { maxEditors: limits.maxEditorsPerRoom, maxViewers: limits.maxViewersPerRoom, allowScreenshots: true, locked: false };
    /** Planned start of the meeting (epoch ms), or null. The timer starts by itself at that moment. */
    this.startsAt = null;

    /** socketId -> public user object */
    this.users = new Map();
    /** socketId -> { clientKey, tabId } (never sent to clients) */
    this.sessions = new Map();
    /** clientKey -> role the host explicitly assigned, so it survives a page refresh */
    this.savedRoles = new Map();
    /** clientKeys of everyone who has been in the room: they may return while it is locked */
    this.members = new Set();
    /** clientKeys removed by the host */
    this.banned = new Set();
    /** tabId -> timeout for the delayed "left the room" message (cancelled when the tab reconnects) */
    this.pendingLeaves = new Map();

    this.emptySince = Date.now();
  }

  get code() {
    return this.doc.getText("code");
  }

  isHostToken(token) {
    return typeof token === "string" && safeEqual(hash(token), this.hostTokenHash);
  }

  list() {
    return [...this.users.values()];
  }

  count(predicate) {
    let n = 0;
    for (const u of this.users.values()) if (predicate(u)) n++;
    return n;
  }

  editorCount() {
    return this.count((u) => canEdit(u));
  }

  hostOnline() {
    return this.count((u) => u.role === ROLES.HOST) > 0;
  }

  /** The role a newcomer gets, or null when the room is full. */
  roleFor(clientKey, isHost) {
    if (isHost) return ROLES.HOST;
    if (this.savedRoles.get(clientKey) !== ROLES.VIEWER && this.editorCount() < this.settings.maxEditors) return ROLES.EDITOR;
    return this.count((u) => u.role === ROLES.VIEWER) < this.settings.maxViewers ? ROLES.VIEWER : null;
  }

  /** Socket ids already in the room for the same browser tab (a refresh opens a new socket before the old one closes). */
  staleSocketsForTab(tabId, currentSocketId) {
    if (!tabId) return [];
    return [...this.sessions].filter(([sid, s]) => s.tabId === tabId && sid !== currentSocketId).map(([sid]) => sid);
  }

  /** Adds a user with a role from `roleFor`. Returns the public user object. */
  addUser(socketId, { name, clientKey, tabId, role }) {
    const usedColors = new Set(this.list().map((u) => u.color));

    const user = {
      id: socketId,
      uid: hash(`${this.id}:${clientKey}`).toString("hex").slice(0, 16), // stable across refreshes, does not reveal the key
      name,
      color: COLORS.find((c) => !usedColors.has(c)) || COLORS[this.users.size % COLORS.length],
      role,
      inCall: false,
      muted: false,
      readSeq: 0,
    };
    this.users.set(socketId, user);
    this.sessions.set(socketId, { clientKey, tabId });
    this.members.add(clientKey);
    this.emptySince = null;
    return user;
  }

  removeUser(socketId) {
    const user = this.users.get(socketId);
    const session = this.sessions.get(socketId);
    this.users.delete(socketId);
    this.sessions.delete(socketId);
    if (this.users.size === 0) this.emptySince = Date.now();
    return { user, session };
  }

  /** Changes a non-host user's role. Returns an error message, or null on success. */
  setRole(userId, role) {
    const user = this.users.get(userId);
    if (!user) return "That person is no longer in the room.";
    if (user.role === ROLES.HOST) return "The host's role cannot be changed.";
    if (role !== ROLES.EDITOR && role !== ROLES.VIEWER) return "Unknown role.";
    if (user.role === role) return null;
    if (role === ROLES.EDITOR && this.editorCount() >= this.settings.maxEditors) {
      return `The editor limit (${this.settings.maxEditors}) has been reached. Make someone a viewer first.`;
    }
    user.role = role;
    const session = this.sessions.get(userId);
    if (session) this.savedRoles.set(session.clientKey, role);
    return null;
  }

  /** Applies host settings, clamped to the global limits. */
  updateSettings({ maxEditors, maxViewers, allowScreenshots, locked } = {}) {
    const clamp = (v, min, max, fallback) => (Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : fallback);
    this.settings.maxEditors = clamp(maxEditors, 1, limits.maxEditorsPerRoom, this.settings.maxEditors);
    this.settings.maxViewers = clamp(maxViewers, 0, limits.maxViewersPerRoom, this.settings.maxViewers);
    if (typeof allowScreenshots === "boolean") this.settings.allowScreenshots = allowScreenshots;
    if (typeof locked === "boolean") this.settings.locked = locked;
  }

  /** Plans the start of the meeting; `startsAt: null` cancels it. Returns an error message, or null on success. */
  setSchedule({ startsAt, minutes }) {
    if (startsAt === null) {
      this.startsAt = null;
      return null;
    }
    const ahead = startsAt - Date.now();
    if (!Number.isInteger(startsAt) || ahead <= 0) return "Choose a start time in the future.";
    if (ahead > limits.maxScheduleAheadMs) return "The meeting can be planned up to 7 days ahead.";
    if (!validMinutes(minutes)) return "Choose a length of 30, 60, 90 or 120 minutes.";
    this.timerAction("set", minutes);
    this.startsAt = startsAt;
    return null;
  }

  /** Sets the length without planning a start. Returns an error message, or null on success. */
  setLength(minutes) {
    return this.timerAction("set", minutes) ? null : "Choose a length of 30, 60, 90 or 120 minutes.";
  }

  /** Starts the timer when the planned time has come. Returns true if it did. */
  startIfDue() {
    if (!this.startsAt || Date.now() < this.startsAt) return false;
    this.startsAt = null;
    this.timerAction("reset");
    this.timerAction("start");
    return true;
  }

  /** Brings back what the host's browser remembers after the server lost the room. */
  restore({ settings, startsAt, minutes, question, language }) {
    this.question = sanitize.text(question, limits.maxQuestionChars);
    if (LANGUAGE_IDS.includes(language)) this.language = language;
    this.updateSettings(settings && typeof settings === "object" ? settings : {});
    if (!Number.isInteger(startsAt) || !validMinutes(minutes)) return;
    if (startsAt > Date.now()) {
      this.setSchedule({ startsAt, minutes });
      return;
    }
    // The meeting began while the server was away: resume with the time that is left.
    const left = minutes * 60 - Math.round((Date.now() - startsAt) / 1000);
    if (left <= 0) return;
    this.timerAction("set", minutes);
    this.timer.remaining = left;
    this.timerAction("start");
  }

  /** When the editor limit drops, the most recent editors become viewers. Returns the demoted users. */
  enforceEditorLimit() {
    const demoted = [];
    const editors = this.list().filter((u) => u.role === ROLES.EDITOR).reverse();
    for (const u of editors) {
      if (this.editorCount() <= this.settings.maxEditors) break;
      u.role = ROLES.VIEWER;
      const session = this.sessions.get(u.id);
      if (session) this.savedRoles.set(session.clientKey, ROLES.VIEWER);
      demoted.push(u);
    }
    return demoted;
  }

  ban(userId) {
    const session = this.sessions.get(userId);
    if (session) this.banned.add(session.clientKey);
  }

  timerState() {
    const t = this.timer;
    const remaining = t.running ? Math.max(0, Math.round((t.endsAt - Date.now()) / 1000)) : t.remaining;
    return { duration: t.duration, remaining, running: t.running && remaining > 0 };
  }

  /** Applies a timer action. Returns false when the action is invalid or changes nothing. */
  timerAction(action, minutes) {
    const t = this.timer;
    const now = this.timerState().remaining;
    if (action === "start" && !t.running && now > 0) {
      t.running = true;
      t.endsAt = Date.now() + now * 1000;
    } else if (action === "pause" && t.running) {
      t.running = false;
      t.remaining = now;
      t.endsAt = null;
    } else if (action === "reset") {
      t.running = false;
      t.remaining = t.duration;
      t.endsAt = null;
    } else if (action === "extend" && validMinutes(t.duration / 60 + EXTEND_MINUTES)) {
      const added = EXTEND_MINUTES * 60;
      // After the end the clock runs again; a paused timer stays paused.
      const run = t.running || now === 0;
      t.duration += added;
      t.remaining = now + added;
      t.running = run;
      t.endsAt = run ? Date.now() + t.remaining * 1000 : null;
    } else if (action === "set" && validMinutes(minutes)) {
      t.duration = minutes * 60;
      t.remaining = t.duration;
      t.running = false;
      t.endsAt = null;
    } else {
      return false;
    }
    return true;
  }

  /** Called regularly: returns "warning" once near the end and "ended" once at the end, otherwise null. */
  timerNotice() {
    const t = this.timer;
    if (!t.running) return null;
    const { remaining } = this.timerState();
    if (remaining === 0) {
      t.running = false;
      t.remaining = 0;
      t.endsAt = null;
      return "ended";
    }
    const near = remaining <= WARNING_SECONDS;
    const notice = near && !t.warned ? "warning" : null;
    t.warned = near;
    return notice;
  }

  /** Before a planned meeting starts, only the host may see or change the question and the code. */
  isOpenTo(user) {
    return !!user && (!this.startsAt || user.role === ROLES.HOST);
  }

  /** The planned start. `startsIn` lets clients with a wrong clock count down correctly. */
  schedule() {
    return { startsAt: this.startsAt, startsIn: this.startsAt ? Math.max(0, this.startsAt - Date.now()) : null };
  }

  content() {
    return { yState: Y.encodeStateAsUpdate(this.doc), question: this.question, language: this.language };
  }

  /** Everything a newly joined client needs. */
  snapshot(me) {
    const open = this.isOpenTo(me);
    return {
      roomId: this.id,
      me,
      users: this.list(),
      ...(open ? this.content() : { yState: EMPTY_DOC, question: "", language: "javascript" }),
      messages: this.chat.messages,
      timer: this.timerState(),
      settings: this.settings,
      ...this.schedule(),
      limits: { editors: limits.maxEditorsPerRoom, viewers: limits.maxViewersPerRoom },
    };
  }

  destroy() {
    for (const t of this.pendingLeaves.values()) clearTimeout(t);
    this.pendingLeaves.clear();
    this.doc.destroy();
  }
}

// ---------- permissions ----------

export const canEdit = (user) => user?.role === ROLES.HOST || user?.role === ROLES.EDITOR;
/** Voice calls are limited to the host and editors. Viewers can neither speak nor listen. */
export const canCall = canEdit;
export const canRun = canEdit;
export const canControlTimer = canEdit;
export const isHost = (user) => user?.role === ROLES.HOST;
