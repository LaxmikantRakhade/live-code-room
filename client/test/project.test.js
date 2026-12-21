import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { canRunFile, languageOf, mainLanguage, mainName, makeZip, nameProblem } from "../src/project.js";

test("the main file is named after the language", () => {
  assert.deepEqual(["javascript", "python", "c", "cpp", "java"].map(mainName), ["main.js", "main.py", "main.c", "main.cpp", "Main.java"]);
  assert.equal(mainLanguage("MAIN.py"), "python");
  assert.equal(mainLanguage("utils.py"), undefined);
});

test("file names are checked", () => {
  assert.equal(nameProblem("utils.py", ["main.py"]), null);
  for (const name of ["", "utils", "../etc.py", "a b.py", ".env", "-o.c", "main.py", "x".repeat(40) + ".py", "é.py"]) assert.ok(nameProblem(name), name);
  assert.match(nameProblem("Utils.py", ["utils.py"]), /already exists/);
});

test("the language follows the extension", () => {
  assert.equal(languageOf("list.H"), "cpp");
  assert.equal(languageOf("notes.txt"), "plaintext");
  assert.ok(canRunFile("a.py"));
  assert.ok(!canRunFile("a.h"));
});

test("the zip archive can be unpacked", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zip-"));
  try {
    const files = [{ name: "main.py", code: "print('नमस्ते')\n" }, { name: "empty.txt", code: "" }, { name: "data.csv", code: "a,b\n".repeat(5000) }];
    fs.writeFileSync(path.join(dir, "all.zip"), Buffer.from(await makeZip(files).arrayBuffer()));
    const unpack = "import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])";
    execFileSync("python3", ["-c", unpack, path.join(dir, "all.zip"), path.join(dir, "out")]);
    for (const { name, code } of files) assert.equal(fs.readFileSync(path.join(dir, "out", name), "utf8"), code);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
