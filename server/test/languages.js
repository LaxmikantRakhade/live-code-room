// Runs programs with basic and newer language features on a real server: node server/test/languages.js <url>
// It also checks that programs are isolated from the network and from each other.
// CI uses it against the Docker image, which contains the compilers of the live site.

import { closeAll, createRoomAsHost, emit, sleep } from "./helpers.js";

const CASES = {
  javascript: {
    "classes, async, BigInt": { code: `class A { #x = 1; get x() { return this.#x; } }\nconst wait = async () => { await new Promise((r) => setTimeout(r, 20)); return [3, 1].toSorted(); };\nwait().then((v) => console.log(new A().x, v.join(), 10n ** 20n, [1, [2]].flat().at(-1)));`, out: "1 1,3 100000000000000000000n 2" },
    "input and modules": { code: `const { sum } = require("./sum.js");\nconsole.log(sum(require("fs").readFileSync(0, "utf8").split(" ").map(Number)));`, stdin: "4 5", files: [{ name: "sum.js", code: "exports.sum = (list) => list.reduce((a, b) => a + b, 0);" }], out: "9" },
    "import and top-level await": { code: `import fs from "node:fs";\nconst v = await Promise.resolve(7);\nconsole.log(v, typeof fs.readFileSync);`, out: "7 function" },
  },
  python: {
    "dataclass, match, async": { code: `import asyncio, collections\nfrom dataclasses import dataclass\n@dataclass\nclass P:\n    x: int\nasync def f():\n    await asyncio.sleep(0.01)\n    return 5\nmatch P(1):\n    case P(x=1): print(asyncio.run(f()), 2**70, collections.Counter("aab").most_common(1))`, out: "5 1180591620717411303424 [('a', 2)]" },
    "input, threads, sqlite": { code: `import threading, sqlite3\nn = int(input())\nprint(n, sum(map(int, input().split())))\nt = threading.Thread(target=print, args=("thread",)); t.start(); t.join()\nprint(sqlite3.connect(":memory:").execute("select 1+1").fetchone()[0])`, stdin: "2\n4 5", out: "2 9\nthread\n2" },
    "deep recursion": { code: `import sys\nsys.setrecursionlimit(20000)\ndef f(n): return 0 if n == 0 else 1 + f(n - 1)\nprint(f(9000))`, out: "9000" },
    numpy: { code: `import numpy as np\na = np.array([[1, 2], [3, 4]])\nprint((a @ a).tolist(), a.mean())`, out: "[[7, 10], [15, 22]] 2.5" },
  },
  c: {
    "structs, pointers, files": { code: `#include <stdio.h>\n#include <stdlib.h>\n#include <math.h>\ntypedef struct N { int v; struct N *next; } N;\nint cmp(const void *a, const void *b) { return *(int *)a - *(int *)b; }\nint main() {\n  N *h = NULL;\n  for (int i = 0; i < 3; i++) { N *n = malloc(sizeof *n); *n = (N){i, h}; h = n; }\n  int a[] = {3, 1, 2}; qsort(a, 3, sizeof(int), cmp);\n  FILE *f = fopen("t.txt", "w"); fputs("file", f); fclose(f);\n  char b[9]; f = fopen("t.txt", "r"); fgets(b, 9, f);\n  printf("%d %d%d%d %.2f %s", h->v, a[0], a[1], a[2], sqrt(2), b);\n}`, out: "2 123 1.41 file" },
    "input and threads": { code: `#include <stdio.h>\n#include <pthread.h>\nvoid *f(void *x) { *(int *)x += 1; return 0; }\nint main() { int n; scanf("%d", &n); pthread_t t; pthread_create(&t, 0, f, &n); pthread_join(t, 0); printf("%d", n); }`, stdin: "4", out: "5" },
  },
  cpp: {
    "bits/stdc++.h, smart pointers, STL": { code: `#include <bits/stdc++.h>\nusing namespace std;\nstruct S { virtual ~S() {} virtual int a() = 0; };\nstruct Q : S { int a() override { return 4; } };\nint main() {\n  map<string, int> m{{"a", 1}}; auto [k, v] = *m.begin();\n  unique_ptr<S> p = make_unique<Q>(); optional<int> o = 5; priority_queue<int> q; q.push(9);\n  try { throw runtime_error("ex"); } catch (exception &e) { cout << k << v << p->a() << *o << q.top() << e.what(); }\n}`, out: "a1459ex" },
    "C++20 concepts and ranges": { code: `#include <iostream>\n#include <ranges>\n#include <vector>\ntemplate <typename T> concept Adds = requires(T a) { a + a; };\nauto twice(Adds auto x) { return x + x; }\nint main() { std::vector v{1, 2, 3}; for (int x : v | std::views::filter([](int i) { return i % 2; })) std::cout << twice(x); }`, out: "26" },
    "input and threads": { code: `#include <iostream>\n#include <thread>\nint main() { int a, b; std::cin >> a >> b; std::thread t([&] { a += b; }); t.join(); std::cout << a; }`, stdin: "4 5", out: "9" },
  },
  java: {
    "streams, records, pattern matching": { code: `import java.util.*;\nimport java.util.stream.*;\npublic class Main {\n  sealed interface Shape permits Circle, Square {}\n  record Circle(int r) implements Shape {}\n  record Square(int a) implements Shape {}\n  static int size(Shape s) { return switch (s) { case Circle(int r) -> r; case Square(int a) when a > 2 -> a * a; case Square q -> 0; }; }\n  public static void main(String[] args) throws Exception {\n    System.out.println(List.of(3, 1, 2).stream().sorted().map(String::valueOf).collect(Collectors.joining(",")) + " " + size(new Circle(5)) + size(new Square(3)));\n    Thread.ofVirtual().start(() -> System.out.println("thread")).join();\n  }\n}`, out: "1,2,3 59\nthread" },
    "input and any class name": { code: `import java.util.*;\npublic class Sum { public static void main(String[] a) { Scanner s = new Scanner(System.in); int n = s.nextInt(), t = 0; while (n-- > 0) t += s.nextInt(); System.out.println(t); } }`, stdin: "2\n4 5", out: "9" },
  },
};

let failed = 0;
const host = await createRoomAsHost(process.argv[2]);
for (const [language, cases] of Object.entries(CASES)) {
  for (const [name, { out, ...program }] of Object.entries(cases)) {
    let res;
    while ((res = await emit(host.s, "run", { language, ...program })).code === "RATE_LIMITED") await sleep(1000);
    const text = (res.lines || [{ text: res.error }]).map((l) => l.text).join("\n").trim();
    const ok = res.exitCode === 0 && text === out;
    if (!ok) failed++;
    console.log(ok ? "ok  " : "FAIL", language, name, `${res.ms} ms`, ok ? "" : `\n${text}`);
  }
}

// ---------- isolation ----------
const python = async (from, code) => (await emit(from.s, "run", { language: "python", code })).lines.map((l) => l.text).join("\n");
const check = (name, actual, expected) => {
  if (actual !== expected) failed++;
  console.log(actual === expected ? "ok  " : "FAIL", name, actual === expected ? "" : `\n${actual}`);
};
const attempt = (code) => `try:\n    ${code}\n    print("allowed")\nexcept Exception as e:\n    print("blocked")`;
await sleep(6000); // let the rate limit recover
check("no network", await python(host, `import socket\n${attempt('socket.create_connection(("1.1.1.1", 80), 2)')}\n${attempt("socket.socket(socket.AF_INET6)")}`), "blocked\nblocked");
check("no new namespaces", await python(host, 'import ctypes\nprint(ctypes.CDLL(None).unshare(0x10000000))'), "-1");
check("the server's environment is hidden", await python(host, attempt('open(f"/proc/{__import__(\'os\').getppid()}/environ").read()')), "blocked");
await sleep(6000);
const other = await createRoomAsHost(process.argv[2]);
const [seen] = await Promise.all([
  python(other, `import glob, time\ntime.sleep(1.5)\nmine = __file__\nfor f in glob.glob("/tmp/lcr-*/*"):\n    if f != mine: print("found", f)\nfor d in glob.glob("/tmp/lcr-*"):\n    if not mine.startswith(d):\n        ${attempt("print(glob.os.listdir(d))").replaceAll("\n", "\n        ")}`),
  python(host, 'import time\nopen("secret.txt", "w").write("x")\nopen("/tmp/leftover.txt", "w").write("x")\ntime.sleep(4)'),
]);
check("programs cannot see each other's files", seen, "blocked");
await sleep(3000);
check("nothing is left behind", await python(host, 'import os\nprint(os.path.exists("/tmp/leftover.txt"))'), "False");

closeAll();
process.exit(failed ? 1 : 0);
