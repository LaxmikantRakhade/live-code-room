// Poore server ke tests: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { startServer, user, emit, once, sleep, newRoom, connect, closeAll } from "./helpers.js";

let server;
before(async () => { server = await startServer(); });
after(() => { closeAll(); server.kill(); });

test("room banana, host token wala host banta hai", async () => {
  const room = newRoom();
  const host = await user(room, "Host", { hostToken: "tok1" });
  const guest = await user(room, "Guest");
  assert.equal(host.res.me.isHost, true);
  assert.equal(guest.res.me.isHost, false);
  assert.ok(host.text.toString().includes("twoSum"), "starter code mila");
  host.s.close(); guest.s.close();
});

test("naya room starter code ke saath (khaali lastCode se bhi)", async () => {
  const room = newRoom();
  const s = await connect();
  const res = await emit(s, "join-room", { roomId: room, name: "A", key: "kA", tab: "tA", lastCode: "" });
  const doc = new Y.Doc(); Y.applyUpdate(doc, new Uint8Array(res.yState));
  assert.match(doc.getText("code").toString(), /swagat/);
  s.close();
});

test("do log ek saath type karein to dono ka text bachta hai (Yjs)", async () => {
  const room = newRoom();
  const a = await user(room, "A", { hostToken: "t" });
  const b = await user(room, "B");
  a.text.delete(0, a.text.length); await sleep(150);
  a.text.insert(0, "AAA"); b.text.insert(0, "BBB"); // dono ek hi waqt
  await sleep(300);
  assert.equal(a.text.toString(), b.text.toString(), "dono ke paas same code");
  assert.ok(a.text.toString().includes("AAA") && a.text.toString().includes("BBB"), "kisi ka text nahi mita");
  const late = await user(room, "Late"); // baad me aane wale ko bhi wahi
  assert.equal(late.text.toString(), a.text.toString());
  [a, b, late].forEach((u) => u.s.close());
});

test("viewer ka code change server nahi maanta", async () => {
  const room = newRoom();
  const host = await user(room, "Host", { hostToken: "t" });
  await emit(host.s, "settings", { maxParticipants: 1 });
  const v = await user(room, "Viewer");
  assert.equal(v.res.me.participant, false);
  v.text.insert(0, "HACK"); await sleep(250);
  assert.ok(!host.text.toString().includes("HACK"));
  host.s.close(); v.s.close();
});

test("limits: 10 log, 5 participants, 11th ko mana", async () => {
  const room = newRoom();
  const users = [await user(room, "Host", { hostToken: "t" })];
  for (let i = 1; i < 10; i++) users.push(await user(room, "U" + i));
  await sleep(100);
  const list = users[0].users;
  assert.equal(list.length, 10);
  assert.equal(list.filter((u) => u.participant).length, 5);
  const extra = await user(room, "Extra");
  assert.match(extra.error, /full/);
  users.forEach((u) => u.s.close()); extra.s.close();
});

test("refresh (same tab) se room ka count nahi badhta", async () => {
  const room = newRoom();
  const host = await user(room, "Host", { hostToken: "t" });
  await emit(host.s, "settings", { maxPeople: 2 });
  const first = await user(room, "A", { tab: "tab-A" });
  for (let i = 0; i < 4; i++) { const again = await user(room, "A", { tab: "tab-A" }); assert.equal(again.error, undefined); } // purana socket band kiye bina
  await sleep(100);
  assert.equal(host.users.length, 2);
  host.s.close(); first.s.close();
});

test("host: participant/viewer badalna, limit, kick + ban", async () => {
  const room = newRoom();
  const host = await user(room, "Host", { hostToken: "t" });
  await emit(host.s, "settings", { maxParticipants: 2 });
  const a = await user(room, "A");
  const b = await user(room, "B");
  assert.equal(b.res.me.participant, false, "limit full: B viewer");
  const no = await emit(host.s, "set-perm", { id: b.s.id, participant: true });
  assert.match(no.error, /limit/);
  await emit(host.s, "set-perm", { id: a.s.id, participant: false });
  const yes = await emit(host.s, "set-perm", { id: b.s.id, participant: true });
  assert.equal(yes.ok, true);
  const notHost = await emit(a.s, "settings", { maxPeople: 2 });
  assert.match(notHost.error, /host/);
  const kicked = once(a.s, "kicked");
  await emit(host.s, "kick", { id: a.s.id });
  await kicked;
  const again = await user(room, "A");
  assert.match(again.error, /hata/);
  [host, b].forEach((u) => u.s.close()); a.s.close(); again.s.close();
});

test("call: participant bolta, viewer sirf sunta, host band kare to nikalta", async () => {
  const room = newRoom();
  const host = await user(room, "Host", { hostToken: "t" });
  await emit(host.s, "settings", { maxParticipants: 1 });
  const v = await user(room, "Viewer");
  const c1 = await emit(host.s, "call-join");
  const c2 = await emit(v.s, "call-join");
  assert.equal(c1.listenOnly, false);
  assert.equal(c2.listenOnly, true);
  assert.deepEqual(c2.peers, [host.s.id]);
  const forced = once(v.s, "call-force-end");
  await emit(host.s, "settings", { viewersCanListen: false });
  await forced;
  const c3 = await emit(v.s, "call-join");
  assert.match(c3.error, /permission/);
  host.s.close(); v.s.close();
});

test("chat, question (sirf host), timer (sirf participant)", async () => {
  const room = newRoom();
  const host = await user(room, "Host", { hostToken: "t" });
  await emit(host.s, "settings", { maxParticipants: 1 });
  const v = await user(room, "Viewer");
  const msg = once(host.s, "chat", (m) => m.text === "hello");
  v.s.emit("chat", "hello");
  assert.equal((await msg).text, "hello");
  const q = once(v.s, "question");
  host.s.emit("question", "Two Sum karo");
  assert.equal(await q, "Two Sum karo");
  let changed = false; host.s.on("question", () => (changed = true));
  v.s.emit("question", "hack"); await sleep(150);
  assert.equal(changed, false, "viewer question nahi badal sakta");
  let ticked = false; host.s.on("timer", () => (ticked = true));
  v.s.emit("timer", { action: "start" }); await sleep(150);
  assert.equal(ticked, false, "viewer timer nahi chala sakta");
  const t = once(v.s, "timer");
  host.s.emit("timer", { action: "start" });
  assert.equal((await t).running, true);
  host.s.close(); v.s.close();
});

test("run: 5 languages + stdin + errors", async () => {
  const room = newRoom();
  const host = await user(room, "Host", { hostToken: "t" });
  const cases = [
    ["javascript", "console.log(1 + 2)", "", "3"],
    ["python", "print(int(input()) * 2)", "21", "42"],
    ["c", "#include <stdio.h>\nint main(){int a,b;scanf(\"%d %d\",&a,&b);printf(\"%d\\n\",a+b);}", "40 2", "42"],
    ["cpp", "#include <bits/stdc++.h>\nusing namespace std;int main(){vector<int>v{3,1,2};sort(v.begin(),v.end());cout<<v[0]<<v[1]<<v[2];}", "", "123"],
    ["java", "import java.util.*;\npublic class Solution{public static void main(String[] a){System.out.println(new Scanner(System.in).nextLine()+\"!\");}}", "hi", "hi!"],
  ];
  for (const [language, code, stdin, want] of cases) {
    const out = await emit(host.s, "run", { language, code, stdin });
    assert.equal(out.lines.map((l) => l.text).join("\n").trim(), want, language);
  }
  const bad = await emit(host.s, "run", { language: "c", code: "int main(){ return x; }" });
  assert.match(bad.lines[0].text, /Compile error/);
  const loop = await emit(host.s, "run", { language: "python", code: "while True: pass" });
  assert.match(loop.lines.at(-1).text, /second/);
  host.s.close();
});

test("galat data se server crash nahi hota", async () => {
  const s = await connect();
  s.emit("join-room", null, () => {});
  s.emit("y-update", "not binary");
  s.emit("awareness", { a: 1 });
  s.emit("run", null, () => {});
  s.emit("set-perm", null, () => {});
  s.emit("timer", null);
  await sleep(200);
  const ok = await user(newRoom(), "StillWorks", { hostToken: "t" });
  assert.equal(ok.res.me.isHost, true);
  s.close(); ok.s.close();
});
