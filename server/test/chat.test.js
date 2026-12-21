// Chat features: replies, reactions, editing, deleting and read receipts.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, createRoomAsHost, joinAs, once, receives, sleep, startServer } from "./helpers.js";

let server;
let host;
let guest;
before(async () => {
  server = await startServer(4605);
  host = await createRoomAsHost(server.url);
  guest = await joinAs(server.url, host.roomId, "Guest");
});
after(() => {
  closeAll();
  server.proc.kill();
});

async function send(from, to, data) {
  const text = typeof data === "string" ? data : data.text;
  const got = once(to.s, "chat", (m) => m.text === text);
  from.s.emit("chat", data);
  return got;
}
const change = (from, event, data) => {
  const got = once(host.s, "chat-update", (m) => m.id === data.id);
  from.s.emit(event, data);
  return got;
};

test("replies quote the original and follow edits and deletion", async () => {
  const original = await send(host, guest, "original");
  const reply = await send(guest, host, { text: "a reply", replyTo: original.id });
  assert.deepEqual(reply.replyTo, { id: original.id, name: "Host", text: "original" });

  let quote = once(guest.s, "chat-update", (m) => m.id === reply.id);
  const edited = await change(host, "chat-edit", { id: original.id, text: "changed" });
  assert.equal(edited.edited, true);
  assert.equal((await quote).replyTo.text, "changed");

  quote = once(guest.s, "chat-update", (m) => m.id === reply.id);
  const deleted = await change(host, "chat-delete", { id: original.id });
  assert.deepEqual([deleted.deleted, deleted.text], [true, ""]);
  assert.equal((await quote).replyTo.text, "Deleted message");
});

test("reactions: one per person, toggled by repeating, emoji only", async () => {
  const { id } = await send(host, guest, "react to me");
  const emojis = (m) => Object.values(m.reactions).map((r) => r.emoji);
  assert.deepEqual(emojis(await change(guest, "chat-react", { id, emoji: "👍" })), ["👍"]);
  assert.deepEqual(emojis(await change(guest, "chat-react", { id, emoji: "❤️" })), ["❤️"]);
  assert.deepEqual(emojis(await change(guest, "chat-react", { id, emoji: "❤️" })), []);
  for (const emoji of ["<b>", "abc", "👍👍", "", null]) guest.s.emit("chat-react", { id, emoji });
  assert.equal(await receives(host.s, "chat-update"), false);
});

test("only the author can edit; the author or the host can delete", async () => {
  const fromHost = await send(host, guest, "host message");
  guest.s.emit("chat-edit", { id: fromHost.id, text: "hacked" });
  guest.s.emit("chat-delete", { id: fromHost.id });
  assert.equal(await receives(host.s, "chat-update"), false);
  const fromGuest = await send(guest, host, "guest message");
  assert.equal((await change(host, "chat-delete", { id: fromGuest.id })).deleted, true);
});

test("the author can still edit after a refresh", async () => {
  const { id } = await send(guest, host, "before refresh");
  guest = await joinAs(server.url, host.roomId, "Guest", { clientKey: guest.clientKey, tabId: guest.tabId });
  assert.equal((await change(guest, "chat-edit", { id, text: "after refresh" })).text, "after refresh");
});

test("read receipts are shared and cannot go beyond the last message", async () => {
  const { seq } = await send(host, guest, "read me");
  const read = once(host.s, "chat-read");
  guest.s.emit("chat-read", 999_999);
  assert.deepEqual(await read, { [guest.me.id]: seq });
  guest.s.emit("chat-read", 1);
  assert.equal(await receives(host.s, "chat-read", 700), false);
});

test("stickers carry an id and a caption, and cannot be edited", async () => {
  const sticker = await send(host, guest, { text: "Great job!", sticker: "great-job" });
  assert.equal(sticker.sticker, "great-job");
  host.s.emit("chat-edit", { id: sticker.id, text: "changed" });
  assert.equal(await receives(guest.s, "chat-update"), false);
  assert.equal((await send(host, guest, { text: "bad id", sticker: "../x" })).sticker, undefined);
});

test("messages carry the sender's role at the time of sending", async () => {
  await sleep(2500); // let the chat rate limit recover
  assert.equal((await send(host, guest, "from the host")).role, "host");
  assert.equal((await send(guest, host, "from an editor")).role, "editor");
  host.s.emit("set-role", { userId: guest.me.id, role: "viewer" });
  await once(guest.s, "users", (list) => list.some((u) => u.id === guest.me.id && u.role === "viewer"));
  assert.equal((await send(guest, host, "from a viewer")).role, "viewer");
});
