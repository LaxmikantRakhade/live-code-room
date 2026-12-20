// Code runner: user ka code server pe compile + run karta hai (C, C++, Java, Python, JavaScript)
// Safety: time limit, output limit, ek waqt me limited runs, alag temp folder, koi secret env nahi

import { spawn } from "child_process"; // dusra program (gcc, python) chalane ke liye
import fs from "fs/promises";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const INCLUDE = path.join(path.dirname(fileURLToPath(import.meta.url)), "include"); // bits/stdc++.h yahan hai (Mac ke liye)

const RUN_TIMEOUT = 5000; // program 5 sec se zyada nahi chalega
const COMPILE_TIMEOUT = 15000; // compile ke liye 15 sec
const MAX_OUTPUT = 64 * 1024; // 64 KB se zyada output nahi
const MAX_PARALLEL = 3; // poore server pe ek saath max 3 run
let active = 0; // abhi kitne chal rahe hain

// har language: file ka naam, compile command (agar chahiye), run command
const LANGS = {
  javascript: { file: "main.js", run: ["node", "main.js"] },
  python: { file: "main.py", run: ["python3", "-u", "main.py"] },
  c: { file: "main.c", compile: ["gcc", "-O2", "-std=c17", "-o", "main", "main.c", "-lm"], run: ["./main"] },
  cpp: { file: "main.cpp", compile: ["g++", "-O2", "-std=c++17", "-I", INCLUDE, "-o", "main", "main.cpp"], run: ["./main"] },
  java: { file: "Main.java", compile: ["javac", "-encoding", "UTF-8", "Main.java"], run: ["java", "-Xss64m", "-Xmx256m", "Main"] },
};
export const LANGUAGE_IDS = Object.keys(LANGS);

// ek command chalao, time limit ke saath
function exec(cmd, args, { cwd, stdin = "", timeout }) {
  return new Promise((resolve) => {
    const env = { PATH: process.env.PATH, HOME: cwd, LANG: "C.UTF-8" }; // server ke secrets (API keys) program ko nahi milte
    let child;
    try {
      child = spawn(cmd, args, { cwd, env, detached: true }); // detached = apna group, poora group kill kar sakein
    } catch (err) {
      return resolve({ stdout: "", stderr: String(err.message), code: -1, timedOut: false });
    }
    let stdout = "", stderr = "", size = 0, timedOut = false, cut = false;

    const kill = () => { try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); } }; // program + uske bacche sab band
    const timer = setTimeout(() => { timedOut = true; kill(); }, timeout);

    const collect = (which) => (chunk) => { // output jama karo, limit ke andar
      size += chunk.length;
      if (size > MAX_OUTPUT) { if (!cut) { cut = true; kill(); } return; }
      if (which === "out") stdout += chunk; else stderr += chunk;
    };
    child.stdout.on("data", collect("out"));
    child.stderr.on("data", collect("err"));
    child.on("error", (err) => { stderr += err.code === "ENOENT" ? `${cmd} server pe install nahi hai` : err.message; });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code, signal, timedOut, cut }); // signal = crash ka kaaran (jaise SIGSEGV)
    });
    child.stdin.on("error", () => {}); // program ne input nahi padha to error mat do
    child.stdin.end(stdin); // input (stdin) bhejo
  });
}

// output ko lines me todo: { type: "log" | "error" | "info", text }
const toLines = (text, type) => text.replace(/\n$/, "").split("\n").filter((t, i, a) => t || a.length > 1).map((t) => ({ type, text: t }));

export async function runCode({ language, code, stdin = "" }) {
  const lang = LANGS[language];
  if (!lang) return { lines: [{ type: "error", text: `${language} support nahi hai` }], ms: 0 };
  if (active >= MAX_PARALLEL) return { lines: [{ type: "error", text: "Server busy hai, 2 second baad dobara Run dabao" }], ms: 0 };

  active++;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lcr-")); // har run ka alag folder
  const start = Date.now();
  const lines = [];
  try {
    let src = code;
    if (language === "java") src = code.replace(/public\s+class\s+\w+/, "public class Main"); // class ka naam kuch bhi ho, Main bana do
    await fs.writeFile(path.join(dir, lang.file), src);

    if (lang.compile) { // C, C++, Java: pehle compile
      const c = await exec(lang.compile[0], lang.compile.slice(1), { cwd: dir, timeout: COMPILE_TIMEOUT });
      if (c.code !== 0 || c.timedOut) {
        lines.push({ type: "info", text: "❌ Compile error" });
        lines.push(...toLines(c.stderr || c.stdout || "Compile time limit khatam", "error"));
        return { lines: lines.slice(0, 300), ms: Date.now() - start, exitCode: c.code };
      }
    }

    const r = await exec(lang.run[0], lang.run.slice(1), { cwd: dir, stdin, timeout: RUN_TIMEOUT }); // program chalao
    if (r.stdout) lines.push(...toLines(r.stdout, "log"));
    if (r.stderr) lines.push(...toLines(r.stderr, "error"));
    lines.splice(280); // bahut lambi list ho to kaat do, neeche ke message ke liye jagah
    const CRASH = { SIGSEGV: "galat memory access, jaise null pointer ya array ke bahar", SIGFPE: "zero se divide", SIGABRT: "program ne khud abort kiya" };
    if (r.signal && !r.timedOut && !r.cut) lines.push({ type: "error", text: `💥 Program crash hua: ${r.signal}${CRASH[r.signal] ? ` (${CRASH[r.signal]})` : ""}` });
    else if (r.code && !r.timedOut && !r.cut) lines.push({ type: "error", text: `Program error ke saath band hua (exit code ${r.code})` }); // jaise segfault, exception
    if (r.timedOut) lines.push({ type: "error", text: `⏱ ${RUN_TIMEOUT / 1000} second me khatam nahi hua (infinite loop ya input ka intezaar?), rok diya` });
    if (r.cut) lines.push({ type: "warn", text: "✂ Output bahut bada tha, kaat diya (64 KB limit)" });
    return { lines: lines.slice(0, 300), ms: Date.now() - start, exitCode: r.code };
  } finally {
    active--;
    fs.rm(dir, { recursive: true, force: true }).catch(() => {}); // temp folder saaf
  }
}
