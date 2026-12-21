// Security tests: HTTP headers, origin checks, rate limits, connection and room quotas.

import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import { closeAll, connect, createRoomAsHost, emit, joinAs, once, sleep, startServer } from "./helpers.js";

let server;
let strict; // a second server with low quotas
before(async () => {
  server = await startServer(4603);
  strict = await startServer(4604, { MAX_CONNECTIONS_PER_IP: "3", ROOM_CREATIONS_PER_IP_PER_HOUR: "2", MAX_ROOMS: "50" });
});
after(() => {
  closeAll();
  server.proc.kill();
  strict.proc.kill();
});

describe("HTTP", () => {
  test("security headers are set", async () => {
    const res = await fetch(`${server.url}/health`);
    assert.deepEqual(await res.json(), { status: "ok" });
    const csp = res.headers.get("content-security-policy");
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self' 'wasm-unsafe-eval'(;|$)/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    assert.match(res.headers.get("permissions-policy"), /microphone=\(self\)/);
    assert.equal(res.headers.get("x-powered-by"), null);
  });

  test("the ICE endpoint returns STUN servers", async () => {
    const res = await fetch(`${server.url}/ice`);
    const body = await res.json();
    assert.ok(body.iceServers[0].urls.some((u) => u.startsWith("stun:")));
  });

  test("unknown paths return 404 instead of the app", async () => {
    for (const p of ["/.env", "/server/index.js", "/room/../../etc/passwd", "/api/anything"]) {
      const res = await fetch(`${server.url}${p}`);
      assert.equal(res.status, 404, p);
    }
  });
});

const isBuilt = fs.existsSync(new URL("../../client/dist/about.html", import.meta.url));
describe("search engines", { skip: !isBuilt && "the client is not built" }, () => {
  const get = async (path) => {
    const res = await fetch(`${server.url}${path}`, { redirect: "manual" });
    return { res, body: await res.text() };
  };

  test("public pages can be indexed and describe themselves", async () => {
    for (const path of ["/", "/about"]) {
      const { res, body } = await get(path);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-robots-tag"), null);
      assert.ok(body.includes(`<link rel="canonical" href="https://live-code-room.onrender.com${path}"`));
      assert.match(body, /<h1>[^<]+<\/h1>/);
      assert.ok(body.match(/<title>(.*?)<\/title>/)[1].length <= 60);
      JSON.parse(body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    }
    assert.match((await get("/robots.txt")).body, /Sitemap: https:/);
    for (const [, url] of (await get("/sitemap.xml")).body.matchAll(/<loc>(.*?)<\/loc>/g)) assert.equal((await get(new URL(url).pathname)).res.status, 200);
    assert.equal((await get("/about.html")).res.headers.get("location"), "/about");
  });

  test("rooms stay out of search engines", async () => {
    const { res, body } = await get("/room/abcdef1234");
    assert.equal(res.headers.get("x-robots-tag"), "noindex");
    assert.ok(!body.includes("canonical"));
    assert.ok(body.includes("Join a CodeMeet meeting"));
  });
});

describe("Socket.IO origin check", () => {
  test("connections from another website are refused", async () => {
    await assert.rejects(connect(server.url, { extraHeaders: { origin: "https://evil.example" }, transports: ["polling"] }));
  });

  test("connections from the same host are accepted", async () => {
    const s = await connect(server.url, { extraHeaders: { origin: server.url }, transports: ["polling"] });
    assert.ok(s.connected);
  });
});

describe("rate limits", () => {
  test("chat flooding is throttled", async () => {
    const host = await createRoomAsHost(server.url);
    const guest = await joinAs(server.url, host.roomId, "Guest");
    let received = 0;
    guest.s.on("chat", (m) => !m.system && received++);
    for (let i = 0; i < 30; i++) host.s.emit("chat", `spam ${i}`);
    await sleep(400);
    assert.ok(received <= 6, `received ${received} of 30`);
  });

  test("rate-limited requests get an explicit error", async () => {
    const host = await createRoomAsHost(server.url);
    const replies = await Promise.all(Array.from({ length: 15 }, () => emit(host.s, "settings", { maxViewers: 5 })));
    assert.ok(replies.some((r) => r.code === "RATE_LIMITED"));
  });

  test("connections per IP are limited", async () => {
    const sockets = [await connect(strict.url), await connect(strict.url), await connect(strict.url)];
    const fourth = await connect(strict.url);
    const fatal = await once(fourth, "fatal").catch(() => null);
    await sleep(100);
    assert.ok(fatal?.code === "TOO_MANY_CONNECTIONS" || !fourth.connected);
    sockets.forEach((s) => s.close());
    fourth.close();
    await sleep(200);
  });

  test("room creation per IP is limited", async () => {
    const s = await connect(strict.url);
    assert.ok((await emit(s, "create-room")).roomId);
    assert.ok((await emit(s, "create-room")).roomId);
    assert.match((await emit(s, "create-room")).error, /Too many meetings/);
    s.close();
  });
});
