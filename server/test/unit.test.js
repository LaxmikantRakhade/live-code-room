// Unit tests for the room model and the rate limiter (no network).

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { tokenBucket } from "../src/rateLimit.js";
import { canCall, canEdit, newRoomId, Room, sanitize, STARTER_CODE } from "../src/room.js";

const join = (room, id, isHost = false) => room.addUser(id, { name: id, clientKey: `key-${id}`, tabId: `tab-${id}`, role: room.roleFor(`key-${id}`, isHost) });

describe("Room", () => {
  test("host token check", () => {
    const room = new Room("abcdefghij", { hostToken: "correct-token" });
    assert.equal(room.isHostToken("correct-token"), true);
    assert.equal(room.isHostToken("wrong-token"), false);
    assert.equal(room.isHostToken(undefined), false);
  });

  test("starts with starter code unless a valid seed is given", () => {
    assert.equal(new Room("aaaaaa", { hostToken: "t" }).code.toString(), STARTER_CODE);
    assert.equal(new Room("aaaaaa", { hostToken: "t", seedCode: "   " }).code.toString(), STARTER_CODE);
    assert.equal(new Room("aaaaaa", { hostToken: "t", seedCode: "x = 1" }).code.toString(), "x = 1");
    assert.equal(new Room("aaaaaa", { hostToken: "t", seedCode: "x".repeat(200_000) }).code.toString(), STARTER_CODE);
  });

  test("assigns editor until the limit, then viewer", () => {
    const room = new Room("aaaaaa", { hostToken: "t" });
    room.updateSettings({ maxEditors: 2 });
    assert.equal(join(room, "h", true).role, "host");
    assert.equal(join(room, "a").role, "editor");
    assert.equal(join(room, "b").role, "viewer");
  });

  test("permissions by role", () => {
    for (const [role, allowed] of [["host", true], ["editor", true], ["viewer", false]]) {
      assert.equal(canEdit({ role }), allowed);
      assert.equal(canCall({ role }), allowed);
    }
    assert.equal(canCall(undefined), false);
  });

  test("timer actions", () => {
    const room = new Room("aaaaaa", { hostToken: "t" });
    assert.equal(room.timerAction("pause"), false, "nothing to pause");
    assert.equal(room.timerAction("start"), true);
    assert.equal(room.timerState().running, true);
    assert.equal(room.timerAction("set", 0), false);
    assert.equal(room.timerAction("set", 12.5), false);
    assert.equal(room.timerAction("set", 301), false);
    assert.equal(room.timerAction("set", 12), true);
    assert.equal(room.timerAction("set", 15), true);
    assert.deepEqual(room.timerState(), { duration: 900, remaining: 900, running: false });
  });

  test("chat history is capped", () => {
    const room = new Room("aaaaaa", { hostToken: "t" });
    for (let i = 0; i < 250; i++) room.chat.addSystem(String(i));
    assert.equal(room.chat.messages.length, 200);
    assert.equal(room.chat.messages[0].text, "50");
  });
});

describe("sanitize", () => {
  test("room ids", () => {
    assert.equal(sanitize.roomId("abc123def0"), "abc123def0");
    for (const bad of ["abc", "ABCDEFGH", "abc-def-gh", "a".repeat(33), null, {}]) assert.equal(sanitize.roomId(bad), null);
    assert.match(newRoomId(), /^[a-z0-9]{10}$/);
  });

  test("tokens", () => {
    assert.equal(sanitize.token("a0b1-c2_d3"), "a0b1-c2_d3");
    for (const bad of ["short", "has space here", "x".repeat(129), 123]) assert.equal(sanitize.token(bad), null);
  });

  test("names", () => {
    assert.equal(sanitize.name(""), "Guest");
    assert.equal(sanitize.name("  \u0000  "), "Guest");
    assert.equal(sanitize.name("Ada\u202eLovelace"), "AdaLovelace");
  });
});

describe("tokenBucket", () => {
  test("allows a burst, then refuses", () => {
    const allow = tokenBucket({ burst: 3, perSecond: 0.001 });
    assert.deepEqual([allow(), allow(), allow(), allow()], [true, true, true, false]);
  });
});
