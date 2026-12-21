// Compiles and runs untrusted code (C, C++, Java, Python, JavaScript) in a temporary directory.
//
// Defence in depth, see SECURITY.md for the full threat model:
//  - wall-clock timeout, output cap and a global concurrency cap
//  - an empty environment, so server secrets are never visible to the program
//  - on Linux: CPU, memory, file-size and process-count limits through `prlimit`
//  - in Docker: the program runs as a dedicated unprivileged user (RUNNER_UID) that
//    cannot signal the server process or read its environment

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";

const { runTimeoutMs, compileTimeoutMs, maxOutputBytes, maxParallel } = config.runner;
const MAX_LINES = 300;

// macOS (clang) has no <bits/stdc++.h>; we ship a small replacement for local development. Elsewhere it would hide the real one.
const INCLUDE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "include");

const isLinux = process.platform === "linux";
const hasPrlimit = isLinux && spawnSync("prlimit", ["--version"]).status === 0;
const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
const sandboxUser = isRoot && config.runner.uid ? { uid: config.runner.uid, gid: config.runner.gid || config.runner.uid } : null;

const MB = 1024 * 1024;

/**
 * Language definitions.
 * `memory` is the address-space limit for the run step (skipped for runtimes that reserve
 * large virtual ranges up front, such as the JVM and V8, which are capped with their own flags).
 */
const LANGUAGES = {
  javascript: {
    file: "main.js",
    run: ["node", "--max-old-space-size=128", "main.js"],
  },
  python: {
    file: "main.py",
    run: ["python3", "-u", "main.py"],
    memory: 256 * MB,
  },
  c: {
    file: "main.c",
    compile: ["gcc", "-O2", "-std=c17", "-o", "main", "main.c", "-lm"],
    linked: /\.c$/i, // other files of the project that belong to the program
    run: ["./main"],
    memory: 256 * MB,
  },
  cpp: {
    file: "main.cpp",
    compile: ["g++", "-O2", "-std=c++20", ...(process.platform === "darwin" ? ["-I", INCLUDE_DIR] : []), "-o", "main", "main.cpp"],
    linked: /\.(cpp|cc)$/i,
    run: ["./main"],
    memory: 256 * MB,
  },
  java: {
    file: "Main.java",
    compile: ["javac", "-J-Xmx256m", "-J-XX:TieredStopAtLevel=1", "-J-XX:+UseSerialGC", "-encoding", "UTF-8", "Main.java"],
    run: ["java", "-Xmx192m", "-Xss64m", "-XX:TieredStopAtLevel=1", "-XX:+UseSerialGC", "Main"],
  },
};

export const LANGUAGE_IDS = Object.freeze(Object.keys(LANGUAGES));

const SIGNAL_HINTS = {
  SIGSEGV: "invalid memory access, e.g. a null pointer or an out-of-bounds index",
  SIGFPE: "arithmetic error, e.g. division by zero",
  SIGABRT: "the program aborted",
  SIGKILL: "killed, usually because it exceeded the memory or CPU limit",
  SIGXCPU: "CPU time limit exceeded",
  SIGXFSZ: "file size limit exceeded",
};

let active = 0;

/** Wraps a command with Linux resource limits when available. */
function withLimits(cmd, args, { memory, cpuSeconds }) {
  if (!hasPrlimit) return [cmd, args];
  const limits = [`--cpu=${cpuSeconds}`, `--fsize=${8 * MB}`, "--core=0"];
  if (memory) limits.push(`--as=${memory}`);
  if (sandboxUser) limits.push("--nproc=128"); // only meaningful when the count is per sandbox user
  return ["prlimit", [...limits, "--", cmd, ...args]];
}

/** Kills processes that escaped their process group. Runs as the sandbox user, so it can only reach its own. */
function killLeftovers() {
  if (sandboxUser) spawnSync("/bin/sh", ["-c", "kill -9 -1"], sandboxUser);
}

/** Runs one command with a timeout and an output cap. Never rejects. */
function exec(cmd, args, { cwd, stdin = "", timeoutMs, memory }) {
  const [file, argv] = withLimits(cmd, args, { memory, cpuSeconds: Math.ceil(timeoutMs / 1000) + 1 });
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(file, argv, {
        cwd,
        // Deliberately minimal: no secrets, no proxy settings, nothing inherited from the server.
        env: { PATH: process.env.PATH, HOME: cwd, TMPDIR: cwd, LANG: "C.UTF-8", OPENBLAS_NUM_THREADS: "1" },
        detached: true, // own process group, so the whole tree can be killed at once
        ...(sandboxUser || {}),
      });
    } catch (err) {
      resolve({ stdout: "", stderr: String(err.message), code: -1, signal: null, timedOut: false, truncated: false });
      return;
    }

    let stdout = "";
    let stderr = "";
    let size = 0;
    let timedOut = false;
    let truncated = false;

    const killTree = () => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killTree();
    }, timeoutMs);

    const collect = (stream) => (chunk) => {
      size += chunk.length;
      if (size > maxOutputBytes) {
        if (!truncated) {
          truncated = true;
          killTree();
        }
        return;
      }
      if (stream === "stdout") stdout += chunk;
      else stderr += chunk;
    };

    child.stdout.on("data", collect("stdout"));
    child.stderr.on("data", collect("stderr"));
    child.on("error", (err) => {
      stderr += err.code === "ENOENT" ? `${cmd} is not installed on the server` : err.message;
    });
    const finish = (code, signal) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code, signal, timedOut, truncated });
    };
    child.on("close", finish);
    // A detached grandchild can keep the pipes open forever, so "close" may never fire.
    child.on("exit", (code, signal) => {
      killTree();
      setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
        finish(code, signal);
      }, 500).unref();
    });
    child.stdin.on("error", () => {}); // the program may exit without reading its input
    child.stdin.end(stdin);
  });
}

const toLines = (text, type) =>
  text
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => ({ type, text: line }));

const result = (lines, startedAt, exitCode = null) => ({ lines: lines.slice(0, MAX_LINES), ms: Date.now() - startedAt, exitCode });

/**
 * Compiles (if needed) and runs `code` with `stdin`. `files` are other files of the project, for imports.
 * @returns {Promise<{lines: {type: "log"|"error"|"warn"|"info", text: string}[], ms: number, exitCode: number|null}>}
 */
export async function runCode({ language, code, stdin = "", files = [] }) {
  const startedAt = Date.now();
  const lang = LANGUAGES[language];
  if (!lang) return result([{ type: "error", text: `Unsupported language: ${String(language).slice(0, 20)}` }], startedAt);
  if (active >= maxParallel) {
    return result([{ type: "error", text: "The server is busy running other programs. Please try again in a few seconds." }], startedAt);
  }

  active++;
  let dir;
  try {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "lcr-"));
    if (sandboxUser) await fs.chown(dir, sandboxUser.uid, sandboxUser.gid);

    // Java requires the public class to match the file name, so accept any public class name.
    const source = language === "java" ? code.replace(/public\s+class\s+\w+/, "public class Main") : code;
    const file = path.join(dir, lang.file);
    await fs.writeFile(file, source, { mode: 0o644 });
    if (sandboxUser) await fs.chown(file, sandboxUser.uid, sandboxUser.gid);

    for (const extra of files) {
      if (extra.name.toLowerCase() === lang.file.toLowerCase()) continue;
      const target = path.join(dir, path.basename(extra.name));
      await fs.writeFile(target, extra.code, { mode: 0o644 });
      if (sandboxUser) await fs.chown(target, sandboxUser.uid, sandboxUser.gid);
    }

    const lines = [];

    if (lang.compile) {
      const [cmd, ...args] = lang.compile;
      const linked = files.filter((f) => lang.linked?.test(f.name) && f.name !== lang.file && !/\bmain\s*\(/.test(f.code)).map((f) => f.name);
      if (linked.length) args.splice(args.indexOf(lang.file) + 1, 0, ...linked);
      const c = await exec(cmd, args, { cwd: dir, timeoutMs: compileTimeoutMs });
      if (c.code !== 0 || c.timedOut) {
        lines.push({ type: "info", text: "Compilation failed" });
        lines.push(...toLines(c.timedOut ? "The compiler took too long." : c.stderr || c.stdout || "Unknown compiler error.", "error"));
        return result(lines, startedAt, c.code);
      }
    }

    const [cmd, ...args] = lang.run;
    const r = await exec(cmd, args, { cwd: dir, stdin, timeoutMs: runTimeoutMs, memory: lang.memory });
    if (r.stdout) lines.push(...toLines(r.stdout, "log"));
    if (r.stderr) lines.push(...toLines(r.stderr, "error"));
    lines.splice(MAX_LINES - 20);

    if (r.timedOut) {
      lines.push({ type: "error", text: `Time limit exceeded: stopped after ${runTimeoutMs / 1000} seconds (infinite loop, or waiting for input?)` });
    } else if (r.truncated) {
      lines.push({ type: "warn", text: `Output limit exceeded: stopped after ${maxOutputBytes / 1024} KB of output` });
    } else if (r.signal) {
      const hint = SIGNAL_HINTS[r.signal];
      lines.push({ type: "error", text: `Program crashed with ${r.signal}${hint ? ` (${hint})` : ""}` });
    } else if (r.code) {
      lines.push({ type: "error", text: `Program exited with code ${r.code}` });
    }
    return result(lines, startedAt, r.code);
  } catch (err) {
    return result([{ type: "error", text: `Could not run the program: ${err.message}` }], startedAt);
  } finally {
    active--;
    if (active === 0) killLeftovers();
    if (dir) fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export const runnerInfo = Object.freeze({ hasPrlimit, sandboxed: !!sandboxUser });
