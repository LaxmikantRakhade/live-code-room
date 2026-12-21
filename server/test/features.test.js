// Polls, stickers made by people, code files and the two-hour limit.

import assert from "node:assert/strict";
import * as Y from "yjs";
import { after, before, describe, test } from "node:test";
import { closeAll, connect, createRoomAsHost, emit, joinAs, once, receives, sleep, startServer } from "./helpers.js";

let server;
let url;
let host;
let guest;
before(async () => {
  server = await startServer(4606);
  url = server.url;
  host = await createRoomAsHost(url);
  guest = await joinAs(url, host.roomId, "Guest");
});
after(() => {
  closeAll();
  server.proc.kill();
});

const updated = (from, event, data) => {
  const got = once(host.s, "chat-update", (m) => m.id === data.id);
  from.s.emit(event, data);
  return got;
};
const counts = (message) => message.poll.options.map((o) => Object.keys(o.votes).length);

describe("polls", () => {
  async function createPoll(from, poll, text = "Which one?") {
    const got = once(host.s, "chat", (m) => m.poll);
    from.s.emit("chat", { text, poll });
    return got;
  }

  test("one answer per person, which can be changed or taken back", async () => {
    const { id, poll } = await createPoll(guest, { options: [" A ", "B", "A", ""] });
    assert.deepEqual(poll.options.map((o) => o.text), ["A", "B"], "trimmed, without repeats and blanks");
    assert.deepEqual(counts(await updated(host, "poll-vote", { id, option: 0 })), [1, 0]);
    assert.deepEqual(counts(await updated(guest, "poll-vote", { id, option: 0 })), [2, 0]);
    assert.deepEqual(counts(await updated(host, "poll-vote", { id, option: 1 })), [1, 1]);
    assert.deepEqual(counts(await updated(host, "poll-vote", { id, option: 1 })), [1, 0]);
  });

  test("several answers, and nobody votes after the poll is closed", async () => {
    const { id } = await createPoll(host, { options: ["A", "B"], multiple: true });
    await updated(guest, "poll-vote", { id, option: 0 });
    assert.deepEqual(counts(await updated(guest, "poll-vote", { id, option: 1 })), [1, 1]);
    guest.s.emit("poll-close", { id });
    assert.equal(await receives(host.s, "chat-update"), false, "only the author or the host may close it");
    assert.equal((await updated(host, "poll-close", { id })).poll.closed, true);
    guest.s.emit("poll-vote", { id, option: 0 });
    assert.equal(await receives(host.s, "chat-update"), false);
  });

  test("invalid polls and votes are ignored", async () => {
    for (const poll of [{ options: ["only one"] }, { options: "A,B" }, { options: [1, null, {}] }]) guest.s.emit("chat", { text: "Bad poll", poll });
    assert.equal(await receives(host.s, "chat"), false);
    await sleep(3000); // let the rate limit recover
    const { id } = await createPoll(host, { options: ["A", "B"] });
    for (const option of [-1, 2, "0", null, "__proto__"]) guest.s.emit("poll-vote", { id, option });
    assert.equal(await receives(host.s, "chat-update"), false);
  });
});

describe("stickers", () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);
  const upload = (key, body, roomId = host.roomId) => fetch(`${url}/stickers/${roomId}`, { method: "POST", headers: key ? { "x-upload-key": key } : {}, body });

  test("only people in the room can upload, and only PNG or WebP pictures of a limited size", async () => {
    assert.equal((await upload("", PNG)).status, 403);
    assert.equal((await upload("wrong-key", PNG)).status, 403);
    assert.equal((await upload(host.res.uploadKey, PNG, "otherroom123")).status, 403);
    assert.equal((await upload(host.res.uploadKey, "<svg onload=alert(1)>")).status, 400);
    assert.equal((await upload(host.res.uploadKey, Buffer.concat([PNG, Buffer.alloc(400_000)]))).status, 413);
  });

  test("an uploaded sticker is sent once by its owner, served safely, and gone when the message is deleted", async () => {
    const { id } = await (await upload(guest.res.uploadKey, PNG)).json();
    host.s.emit("chat", { text: "", image: id });
    assert.equal(await receives(host.s, "chat"), false, "not somebody else's sticker");
    const got = once(host.s, "chat", (m) => m.image);
    guest.s.emit("chat", { text: "", image: id });
    const message = await got;
    guest.s.emit("chat", { text: "", image: id });
    assert.equal(await receives(host.s, "chat"), false, "not twice");

    const res = await fetch(`${url}/stickers/${host.roomId}/${id}`);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.match(res.headers.get("content-security-policy"), /sandbox/);
    assert.equal((await res.arrayBuffer()).byteLength, PNG.length);

    assert.equal((await updated(guest, "chat-delete", { id: message.id })).image, undefined);
    assert.equal((await fetch(`${url}/stickers/${host.roomId}/${id}`)).status, 404);
  });

  test("uploads are rate-limited", async () => {
    const statuses = [];
    for (let i = 0; i < 10; i++) statuses.push((await upload(guest.res.uploadKey, PNG)).status);
    assert.ok(statuses.includes(201));
    assert.ok(statuses.includes(429));
  });
});

describe("code files", () => {
  const output = (res) => res.lines.map((l) => l.text).join("\n").trim();

  test("a program can use the other files of the room", async () => {
    const cases = [
      ["python", "from utils import double\nprint(double(21))", "utils.py", "def double(x): return x * 2"],
      ["javascript", 'console.log(require("./utils.js").double(21))', "utils.js", "exports.double = (x) => x * 2;"],
      ["c", '#include <stdio.h>\nint twice(int);\nint main(){printf("%d", twice(21));}', "utils.c", "int twice(int x){return x * 2;}"],
      ["cpp", '#include <iostream>\n#include "utils.h"\nint main(){std::cout << twice(21);}', "utils.h", "inline int twice(int x){return x * 2;}"],
      ["java", "public class Main{public static void main(String[] a){System.out.print(Utils.twice(21));}}", "Utils.java", "public class Utils{static int twice(int x){return x * 2;}}"],
    ];
    for (const [language, code, name, content] of cases) {
      const res = await emit(host.s, "run", { language, code, file: "x", files: [{ name, code: content }] });
      assert.equal(output(res), "42", language);
      assert.equal(res.file, "x");
    }
  });

  test("another program of the room is not linked into this one", async () => {
    const res = await emit(guest.s, "run", { language: "c", code: '#include <stdio.h>\nint main(){printf("mine");}', files: [{ name: "other.c", code: "int main(){return 1;}" }] });
    assert.equal(output(res), "mine");
  });

  test("bad file names are refused", async () => {
    const files = ["../evil.py", "/tmp/evil.py", "-x.py", "a/b.py", ".env", 5].map((name) => ({ name, code: "x = 1" }));
    const res = await emit(guest.s, "run", { language: "python", code: "import os\nprint(sorted(os.listdir('.')))", files: [...files, null] });
    assert.equal(output(res), "['main.py']");
  });

  test("the host brings all files back after a restart", async () => {
    const s = await connect(url);
    const data = { roomId: "restored0003", name: "Host", clientKey: "restore-key", hostToken: "a-valid-host-token-123", lastCode: "import utils", lastFiles: [{ name: "utils.py", code: "x = 1" }], restore: { language: "python", title: " Team\nroom " } };
    const res = await emit(s, "join-room", data);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(res.yState));
    const [[id, name]] = [...doc.getMap("files")];
    assert.deepEqual([res.title, name, doc.getText(`file:${id}`).toString()], ["Teamroom", "utils.py", "x = 1"]);
  });
});

describe("end of a meeting", () => {
  test("it closes for everyone and cannot be opened again", async () => {
    const short = await startServer(4607, { MAX_ROOM_SECONDS: "2" });
    try {
      const h = await createRoomAsHost(short.url);
      const g = await joinAs(short.url, h.roomId, "Guest");
      assert.ok(h.res.endsIn > 0 && h.res.endsIn <= 2000);
      await Promise.all([once(h.s, "room-closed", undefined, 5000), once(g.s, "room-closed", undefined, 5000)]);
      const again = await joinAs(short.url, h.roomId, "Host", { hostToken: h.hostToken, lastCode: "x" });
      assert.equal(again.code, "ROOM_CLOSED");
      assert.equal((await joinAs(short.url, h.roomId, "Guest")).code, "ROOM_CLOSED");
    } finally {
      short.proc.kill();
    }
  });

  test("a restart does not extend the time", async () => {
    const s = await connect(url);
    const join = (roomId, openedAt) => emit(s, "join-room", { roomId, name: "Host", clientKey: "restore-key", hostToken: "a-valid-host-token-123", restore: { openedAt, minutes: 120 } });
    const res = await join("restored0004", Date.now() - 90 * 60_000);
    assert.ok(Math.abs(res.endsIn - 30 * 60_000) < 2000);
    assert.equal((await join("restored0005", Date.now() - 121 * 60_000)).code, "ROOM_CLOSED");
  });
});
