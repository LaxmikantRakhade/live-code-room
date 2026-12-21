// Integration tests for rooms, collaboration, roles, host controls, voice-call permissions, chat and timer.

import assert from "node:assert/strict";
import * as Y from "yjs";
import { after, before, describe, test } from "node:test";
import { closeAll, connect, createRoomAsHost, emit, joinAs, once, receives, sleep, startServer } from "./helpers.js";

let server;
let url;
before(async () => {
  server = await startServer(4601);
  url = server.url;
});
after(() => {
  closeAll();
  server.proc.kill();
});

describe("rooms", () => {
  test("the creator becomes host and guests become editors", async () => {
    const host = await createRoomAsHost(url);
    const guest = await joinAs(url, host.roomId, "Guest");
    assert.equal(host.me.role, "host");
    assert.equal(guest.me.role, "editor");
    assert.match(host.roomId, /^[a-z0-9]{10}$/);
    assert.ok(host.text.toString().includes("twoSum"), "new rooms start with the starter code");
  });

  test("joining a room that does not exist fails without the host token", async () => {
    const res = await joinAs(url, "doesnotexist1", "Guest");
    assert.equal(res.code, "ROOM_NOT_FOUND");
  });

  test("the host can reopen a room after a restart, with the code it last saw", async () => {
    const res = await joinAs(url, "restored0001", "Host", { hostToken: "a-valid-host-token-123", lastCode: "print('kept')" });
    assert.equal(res.me.role, "host");
    assert.equal(res.text.toString(), "print('kept')");
  });

  test("a wrong host token does not grant host rights", async () => {
    const host = await createRoomAsHost(url);
    host.s.close();
    await sleep(100);
    const impostor = await joinAs(url, host.roomId, "Impostor", { hostToken: "forged-token-forged-token" });
    assert.equal(impostor.me.role, "editor");
  });

  test("only one tab at a time is host", async () => {
    const host = await createRoomAsHost(url);
    const secondTab = await joinAs(url, host.roomId, "Host", { hostToken: host.hostToken });
    assert.equal(secondTab.me.role, "editor");
  });

  test("invalid room ids are rejected", async () => {
    for (const roomId of ["", "UPPER", "../etc", "a".repeat(40), 42, null]) {
      const s = await connect(url);
      const res = await emit(s, "join-room", { roomId, name: "X", clientKey: "client-key-123" });
      assert.ok(res.error, `rejected ${JSON.stringify(roomId)}`);
    }
  });

  test("names are trimmed, stripped of control characters and length-limited", async () => {
    const host = await createRoomAsHost(url);
    const guest = await joinAs(url, host.roomId, "  Ann\u202e\u0007ie   with   a very very long name indeed  ");
    assert.equal(guest.me.name, "Annie with a very very l");
  });

  test("a page refresh in the same tab does not create a duplicate user", async () => {
    const host = await createRoomAsHost(url);
    await emit(host.s, "settings", { maxEditors: 1, maxViewers: 1 });
    const first = await joinAs(url, host.roomId, "A", { tabId: "tab-refresh-test" });
    for (let i = 0; i < 4; i++) {
      const again = await joinAs(url, host.roomId, "A", { tabId: "tab-refresh-test", clientKey: first.clientKey });
      assert.equal(again.error, undefined);
    }
    await sleep(100);
    assert.equal(host.users.length, 2);
  });

  test("holds 5 editors and 50 viewers, then refuses", async () => {
    const host = await createRoomAsHost(url);
    await Promise.all(Array.from({ length: 54 }, (_, i) => joinAs(url, host.roomId, `U${i}`)));
    await sleep(200);
    assert.equal(host.users.length, 55);
    assert.equal(host.users.filter((u) => u.role === "viewer").length, 50);
    const extra = await joinAs(url, host.roomId, "Extra");
    assert.equal(extra.code, "ROOM_FULL");
  });
});

describe("collaborative editing", () => {
  test("concurrent edits merge without losing text, and late joiners get the same document", async () => {
    const a = await createRoomAsHost(url, "A");
    const b = await joinAs(url, a.roomId, "B");
    a.text.delete(0, a.text.length);
    await sleep(150);
    a.text.insert(0, "AAA");
    b.text.insert(0, "BBB");
    await sleep(300);
    assert.equal(a.text.toString(), b.text.toString());
    assert.ok(a.text.toString().includes("AAA") && a.text.toString().includes("BBB"));
    const late = await joinAs(url, a.roomId, "Late");
    assert.equal(late.text.toString(), a.text.toString());
  });

  test("edits from viewers are ignored by the server", async () => {
    const host = await createRoomAsHost(url);
    await emit(host.s, "settings", { maxEditors: 1 });
    const viewer = await joinAs(url, host.roomId, "Viewer");
    assert.equal(viewer.me.role, "viewer");
    viewer.text.insert(0, "HACK");
    await sleep(250);
    assert.ok(!host.text.toString().includes("HACK"));
    const late = await joinAs(url, host.roomId, "Late");
    assert.ok(!late.text.toString().includes("HACK"), "the server copy was not changed either");
  });

  test("viewers cannot change the language", async () => {
    const host = await createRoomAsHost(url);
    await emit(host.s, "settings", { maxEditors: 1 });
    const viewer = await joinAs(url, host.roomId, "Viewer");
    viewer.s.emit("language-change", "python");
    assert.equal(await receives(host.s, "language-change"), false);
    const editor = host; // the host can
    const seen = once(viewer.s, "language-change");
    editor.s.emit("language-change", "python");
    assert.equal(await seen, "python");
  });
});

describe("host controls", () => {
  test("roles, editor limit, kick and ban", async () => {
    const host = await createRoomAsHost(url);
    await emit(host.s, "settings", { maxEditors: 2 });
    const a = await joinAs(url, host.roomId, "A");
    const b = await joinAs(url, host.roomId, "B");
    assert.equal(a.me.role, "editor");
    assert.equal(b.me.role, "viewer", "the editor limit is full");

    const refused = await emit(host.s, "set-role", { userId: b.me.id, role: "editor" });
    assert.match(refused.error, /limit/);
    await emit(host.s, "set-role", { userId: a.me.id, role: "viewer" });
    assert.deepEqual(await emit(host.s, "set-role", { userId: b.me.id, role: "editor" }), { ok: true });

    assert.match((await emit(a.s, "settings", { maxViewers: 2 })).error, /host/);
    assert.match((await emit(a.s, "kick", { userId: b.me.id })).error, /host/);
    assert.match((await emit(host.s, "set-role", { userId: host.me.id, role: "viewer" })).error, /host/);

    const kicked = once(a.s, "kicked");
    assert.deepEqual(await emit(host.s, "kick", { userId: a.me.id }), { ok: true });
    await kicked;
    const again = await joinAs(url, host.roomId, "A", { clientKey: a.clientKey });
    assert.equal(again.code, "BANNED");
  });

  test("a role set by the host survives a refresh", async () => {
    const host = await createRoomAsHost(url);
    const a = await joinAs(url, host.roomId, "A");
    await emit(host.s, "set-role", { userId: a.me.id, role: "viewer" });
    a.s.close();
    const back = await joinAs(url, host.roomId, "A", { clientKey: a.clientKey });
    assert.equal(back.me.role, "viewer");
  });

  test("lowering the editor limit demotes the most recent editors", async () => {
    const host = await createRoomAsHost(url);
    await joinAs(url, host.roomId, "First");
    await joinAs(url, host.roomId, "Second");
    await emit(host.s, "settings", { maxEditors: 2 });
    await sleep(100);
    assert.equal(host.find("First").role, "editor");
    assert.equal(host.find("Second").role, "viewer");
  });

  test("settings are clamped to the global limits", async () => {
    const host = await createRoomAsHost(url);
    const res = await emit(host.s, "settings", { maxViewers: 999, maxEditors: -3, allowScreenshots: "no" });
    assert.deepEqual(res.settings, { maxEditors: 1, maxViewers: 50, allowScreenshots: true, locked: false });
  });

  test("only the host can set the interview question", async () => {
    const host = await createRoomAsHost(url);
    const guest = await joinAs(url, host.roomId, "Guest");
    const seen = once(guest.s, "question");
    host.s.emit("question", "Implement Two Sum");
    assert.equal(await seen, "Implement Two Sum");
    guest.s.emit("question", "hijacked");
    assert.equal(await receives(host.s, "question"), false);
  });
});

describe("voice call permissions", () => {
  test("the host and editors can join the call; viewers cannot", async () => {
    const host = await createRoomAsHost(url);
    await emit(host.s, "settings", { maxEditors: 2 });
    const editor = await joinAs(url, host.roomId, "Editor");
    const viewer = await joinAs(url, host.roomId, "Viewer");
    assert.equal(viewer.me.role, "viewer");

    assert.deepEqual(await emit(host.s, "call-join"), { peers: [] });
    assert.deepEqual(await emit(editor.s, "call-join"), { peers: [host.me.id] });
    const refused = await emit(viewer.s, "call-join");
    assert.match(refused.error, /host and editors/);
    await sleep(50);
    assert.equal(host.find("Viewer").inCall, false);
  });

  test("viewers cannot send or receive WebRTC signals", async () => {
    const host = await createRoomAsHost(url);
    await emit(host.s, "settings", { maxEditors: 1 });
    const viewer = await joinAs(url, host.roomId, "Viewer");
    await emit(host.s, "call-join");
    viewer.s.emit("signal", { to: host.me.id, data: { sdp: { type: "offer", sdp: "x" } } });
    assert.equal(await receives(host.s, "signal"), false);
  });

  test("signals between two call members are relayed, without extra fields", async () => {
    const host = await createRoomAsHost(url);
    const editor = await joinAs(url, host.roomId, "Editor");
    await emit(host.s, "call-join");
    await emit(editor.s, "call-join");
    const got = once(host.s, "signal");
    editor.s.emit("signal", { to: host.me.id, data: { sdp: { type: "offer", sdp: "v=0" }, evil: "<script>" } });
    assert.deepEqual(await got, { from: editor.me.id, data: { sdp: { type: "offer", sdp: "v=0" } } });
  });

  test("an editor made a viewer is removed from the call", async () => {
    const host = await createRoomAsHost(url);
    const editor = await joinAs(url, host.roomId, "Editor");
    await emit(host.s, "call-join");
    await emit(editor.s, "call-join");
    const ended = once(editor.s, "call-ended");
    const left = once(host.s, "call-left");
    await emit(host.s, "set-role", { userId: editor.me.id, role: "viewer" });
    assert.match((await ended).reason, /viewer/);
    assert.equal(await left, editor.me.id);
    assert.match((await emit(editor.s, "call-join")).error, /host and editors/);
  });

  test("lowering the editor limit removes demoted editors from the call", async () => {
    const host = await createRoomAsHost(url);
    const editor = await joinAs(url, host.roomId, "Editor");
    await emit(editor.s, "call-join");
    const ended = once(editor.s, "call-ended");
    await emit(host.s, "settings", { maxEditors: 1 });
    assert.match((await ended).reason, /viewer/);
  });
});

describe("chat and timer", () => {
  test("everyone can chat; history is sent to late joiners", async () => {
    const host = await createRoomAsHost(url);
    await emit(host.s, "settings", { maxEditors: 1 });
    const viewer = await joinAs(url, host.roomId, "Viewer");
    const msg = once(host.s, "chat", (m) => m.text === "hello");
    viewer.s.emit("chat", "  hello  ");
    const received = await msg;
    assert.equal(received.name, "Viewer");
    const late = await joinAs(url, host.roomId, "Late");
    assert.ok(late.res.messages.some((m) => m.text === "hello"));
  });

  test("the timer is controlled by the host and editors only", async () => {
    const host = await createRoomAsHost(url);
    await emit(host.s, "settings", { maxEditors: 1 });
    const viewer = await joinAs(url, host.roomId, "Viewer");
    viewer.s.emit("timer", { action: "start" });
    assert.equal(await receives(host.s, "timer"), false);
    const t = once(viewer.s, "timer");
    host.s.emit("timer", { action: "start" });
    assert.equal((await t).running, true);
    const preset = once(viewer.s, "timer");
    host.s.emit("timer", { action: "set", minutes: 30 });
    assert.deepEqual(await preset, { duration: 1800, remaining: 1800, running: false });
    host.s.emit("timer", { action: "set", minutes: 45 });
    assert.equal(await receives(viewer.s, "timer"), false, "only preset durations are accepted");
  });
});

describe("locked room", () => {
  test("nobody new can join, but members can come back", async () => {
    const host = await createRoomAsHost(url);
    const guest = await joinAs(url, host.roomId, "Guest");
    assert.match((await emit(guest.s, "settings", { locked: true })).error, /host/);
    assert.equal((await emit(host.s, "settings", { locked: true })).settings.locked, true);
    assert.equal((await joinAs(url, host.roomId, "Stranger")).code, "ROOM_LOCKED");
    guest.s.close();
    assert.equal((await joinAs(url, host.roomId, "Guest", { clientKey: guest.clientKey })).error, undefined);
    host.s.close();
    await sleep(100);
    assert.equal((await joinAs(url, host.roomId, "Host", { hostToken: host.hostToken })).me.role, "host");
  });
});

describe("planned meetings", () => {
  test("the timer starts by itself at the planned time", async () => {
    const host = await createRoomAsHost(url);
    const guest = await joinAs(url, host.roomId, "Guest");
    assert.match((await emit(guest.s, "schedule", { startsAt: Date.now() + 5000, minutes: 30 })).error, /host/);
    assert.match((await emit(host.s, "schedule", { startsAt: Date.now() - 5000, minutes: 30 })).error, /future/);
    assert.match((await emit(host.s, "schedule", { startsAt: Date.now() + 5000, minutes: 0 })).error, /length/);
    assert.match((await emit(host.s, "schedule", { startsAt: Date.now() + 8 * 86_400_000, minutes: 30 })).error, /7 days/);

    const startsAt = Date.now() + 1200;
    const started = once(guest.s, "timer", (t) => t.running);
    assert.deepEqual(await emit(host.s, "schedule", { startsAt, minutes: 30 }), { ok: true });
    assert.equal((await started).duration, 1800);
    assert.ok(Date.now() >= startsAt);
  });

  test("a room can be created with a length and a start time", async () => {
    const s = await connect(url);
    assert.match((await emit(s, "create-room", { minutes: 45 })).error, /length/);
    assert.match((await emit(s, "create-room", { minutes: 60, startsAt: Date.now() - 1000 })).error, /future/);
    const startsAt = Date.now() + 60_000;
    const { roomId } = await emit(s, "create-room", { minutes: 90, startsAt });
    const early = await joinAs(url, roomId, "Early guest");
    assert.equal(early.res.startsAt, startsAt);
    assert.ok(Math.abs(early.res.startsIn - 60_000) < 2000);
    assert.equal(early.res.timer.duration, 5400);
  });

  test("before the start only the host sees and changes the question and code", async () => {
    const s = await connect(url);
    const { roomId, hostToken } = await emit(s, "create-room", { minutes: 30, startsAt: Date.now() + 60_000 });
    const host = await joinAs(url, roomId, "Host", { hostToken });
    const guest = await joinAs(url, roomId, "Guest");
    assert.equal(guest.text.toString(), "");
    const leaks = Promise.all(["question", "y-update", "language-change", "run-start", "run-output"].map((e) => receives(guest.s, e, 1500)));
    host.s.emit("question", "Secret question");
    host.text.insert(0, "// prepared\n");
    host.s.emit("language-change", "python");
    await emit(host.s, "run", { language: "javascript", code: "console.log(1)" });
    guest.s.emit("timer", { action: "start" });
    guest.s.emit("question", "hacked");
    guest.s.emit("language-change", "java");
    assert.match((await emit(guest.s, "run", { language: "javascript", code: "1" })).error, /not started/);
    assert.deepEqual(await leaks, [false, false, false, false, false]);
    const other = await joinAs(url, roomId, "Other");
    assert.equal(other.res.question, "");

    const opened = once(guest.s, "schedule", (p) => p.startsAt === null);
    host.s.emit("timer", { action: "start" });
    const { content } = await opened;
    assert.equal(content.question, "Secret question");
    assert.equal(content.language, "python");
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(content.yState));
    assert.match(doc.getText("code").toString(), /^\/\/ prepared/);
    assert.equal((await joinAs(url, roomId, "Late")).res.timer.running, true);
  });

  test("only the host can add time", async () => {
    const host = await createRoomAsHost(url);
    const editor = await joinAs(url, host.roomId, "Editor");
    editor.s.emit("timer", { action: "extend" });
    assert.equal(await receives(host.s, "timer"), false);
    const longer = once(editor.s, "timer");
    host.s.emit("timer", { action: "extend" });
    assert.equal((await longer).duration, 5400);
  });

  test("a planned meeting can be cancelled", async () => {
    const host = await createRoomAsHost(url);
    await emit(host.s, "schedule", { startsAt: Date.now() + 700, minutes: 30 });
    await emit(host.s, "schedule", { startsAt: null });
    assert.equal(await receives(host.s, "timer", 1500), false);
  });

  test("the host's browser restores settings and the running meeting after a restart", async () => {
    const restore = { settings: { allowScreenshots: false, maxViewers: 20 }, startsAt: Date.now() - 600_000, minutes: 30, question: "Prepared", language: "python" };
    const s = await connect(url);
    const res = await emit(s, "join-room", { roomId: "restored0002", name: "Host", clientKey: "restore-key", hostToken: "a-valid-host-token-123", restore });
    assert.deepEqual(res.settings, { maxEditors: 5, maxViewers: 20, allowScreenshots: false, locked: false });
    assert.deepEqual([res.question, res.language], ["Prepared", "python"]);
    assert.equal(res.timer.running, true);
    assert.ok(Math.abs(res.timer.remaining - 1200) <= 1);
  });
});

describe("robustness", () => {
  test("malformed events do not crash the server", async () => {
    const s = await connect(url);
    s.emit("join-room", null, () => {});
    s.emit("join-room", "string", () => {});
    s.emit("y-update", "not binary");
    s.emit("y-update", Buffer.from([1, 2, 3, 255, 0]));
    s.emit("awareness", { a: 1 });
    s.emit("run", null, () => {});
    s.emit("set-role", null, () => {});
    s.emit("kick", 5, () => {});
    s.emit("timer", null);
    s.emit("signal", { to: { $ne: 1 }, data: null });
    s.emit("create-room");
    await sleep(200);
    const host = await createRoomAsHost(url, "StillWorks");
    assert.equal(host.me.role, "host");
    // a malformed Yjs update from a real editor is ignored too
    host.s.emit("y-update", Buffer.from([0, 0, 0, 9, 9, 9]));
    await sleep(100);
    assert.ok((await joinAs(url, host.roomId, "Probe")).text.toString().includes("twoSum"));
  });
});
