// Code runner tests: all five languages, stdin, compile errors, limits and permissions.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { runCode } from "../src/runner.js";
import { closeAll, createRoomAsHost, emit, joinAs, once, startServer } from "./helpers.js";

let server;
let url;
before(async () => {
  server = await startServer(4602, { SUPER_SECRET_API_KEY: "must-not-leak" });
  url = server.url;
});
after(() => {
  closeAll();
  server.proc.kill();
});

const outputOf = (res) => res.lines.map((l) => l.text).join("\n").trim();

test("runs all five languages with stdin", async () => {
  const host = await createRoomAsHost(url);
  const cases = [
    ["javascript", "console.log(1 + 2)", "", "3"],
    ["python", "print(int(input()) * 2)", "21", "42"],
    ["c", '#include <stdio.h>\nint main(){int a,b;scanf("%d %d",&a,&b);printf("%d\\n",a+b);}', "40 2", "42"],
    ["cpp", "#include <bits/stdc++.h>\nusing namespace std;int main(){vector<int>v{3,1,2};sort(v.begin(),v.end());cout<<v[0]<<v[1]<<v[2];}", "", "123"],
    ["java", 'import java.util.*;\npublic class Solution{public static void main(String[] a){System.out.println(new Scanner(System.in).nextLine()+"!");}}', "hi", "hi!"],
  ];
  for (const [language, code, stdin, expected] of cases) {
    const res = await emit(host.s, "run", { language, code, stdin });
    assert.equal(outputOf(res), expected, language);
    assert.equal(res.exitCode, 0, language);
  }
});

test("the output is shared with the rest of the room", async () => {
  const host = await createRoomAsHost(url);
  const guest = await joinAs(url, host.roomId, "Guest");
  const started = once(guest.s, "run-start");
  const shared = once(guest.s, "run-output");
  await emit(host.s, "run", { language: "python", code: "print('shared')" });
  assert.equal((await started).by, "Host");
  assert.equal(outputOf(await shared), "shared");
});

test("compile errors, runtime errors, timeouts and output limits are reported", async () => {
  const host = await createRoomAsHost(url);
  const compile = await emit(host.s, "run", { language: "c", code: "int main(){ return x; }" });
  assert.equal(compile.lines[0].text, "Compilation failed");

  const crash = await emit(host.s, "run", { language: "python", code: "raise SystemExit(3)" });
  assert.match(crash.lines.at(-1).text, /exited with code 3/);

  const loop = await emit(host.s, "run", { language: "python", code: "while True: pass" });
  assert.match(loop.lines.at(-1).text, /Time limit exceeded/);

  const flood = await emit(host.s, "run", { language: "python", code: "while True: print('x' * 1000)" });
  assert.match(flood.lines.at(-1).text, /Output limit exceeded/);
});

test("programs do not see the server's environment variables", async () => {
  const host = await createRoomAsHost(url);
  const res = await emit(host.s, "run", { language: "javascript", code: "console.log(Object.keys(process.env).sort().join(','))" });
  const keys = outputOf(res);
  assert.ok(!keys.includes("SUPER_SECRET_API_KEY"), keys);
  assert.ok(!keys.includes("PORT"), keys);
});

test("a detached background process cannot hang the runner", async () => {
  const host = await createRoomAsHost(url);
  const code = "import subprocess\nsubprocess.Popen(['sleep', '20'], start_new_session=True)\nprint('main done')";
  const res = await emit(host.s, "run", { language: "python", code });
  assert.equal(outputOf(res), "main done");
  assert.ok(res.ms < 4000, `took ${res.ms} ms`);
});

test("viewers cannot run code", async () => {
  const host = await createRoomAsHost(url);
  await emit(host.s, "settings", { maxEditors: 1 });
  const viewer = await joinAs(url, host.roomId, "Viewer");
  const res = await emit(viewer.s, "run", { language: "python", code: "print(1)" });
  assert.match(res.error, /host and editors/);
});

test("invalid run requests are rejected", async () => {
  const host = await createRoomAsHost(url);
  assert.match((await emit(host.s, "run", { language: "ruby", code: "puts 1" })).error, /Unsupported/);
  assert.match((await emit(host.s, "run", { language: "python", code: "x".repeat(100_001) })).error, /too long/);
  assert.match((await emit(host.s, "run", { language: "python", code: 42 })).error, /Invalid code/);
});

test("one run at a time per person", async () => {
  const host = await createRoomAsHost(url);
  const first = emit(host.s, "run", { language: "python", code: "import time; time.sleep(1); print('done')" });
  const second = await emit(host.s, "run", { language: "python", code: "print(2)" });
  assert.match(second.error, /still in progress/);
  assert.equal(outputOf(await first), "done");
});

test("errors show plain file names", async () => {
  const run = (language, code) => runCode({ language, code });
  const js = await run("javascript", 'function check() {\n  throw new Error("wrong");\n}\ncheck();');
  const text = js.lines.map((l) => l.text).join("\n");
  assert.match(text, /^main\.js:2$/m);
  assert.match(text, /at check \(main\.js:2:9\)/);
  assert.doesNotMatch(text, /lcr-|node:internal|Node\.js v/);
  assert.match((await run("python", "x = 1 / 0")).lines[1].text, /^ {2}File "main\.py", line 1/);
});
