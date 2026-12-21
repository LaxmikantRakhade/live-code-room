// The code files of a room: names, languages and downloads.

export const MAIN = "main"; // id of the first file, which always exists
export const MAX_FILES = 10; // besides the first one
export const MAX_FILE_CHARS = 100_000;
export const MAX_TOTAL_CHARS = 250_000;

const EXTENSIONS = { javascript: "js", python: "py", c: "c", cpp: "cpp", java: "java" };
const LANGUAGES = { js: "javascript", py: "python", c: "c", cpp: "cpp", cc: "cpp", java: "java", h: "cpp", hpp: "cpp" };
const RUNNABLE = new Set(["js", "py", "c", "cpp", "cc", "java"]);

export const isLanguage = (language) => Object.hasOwn(EXTENSIONS, language);
const extensionOf = (name) => name.split(".").at(-1).toLowerCase();
export const mainName = (language) => `${language === "java" ? "Main" : "main"}.${EXTENSIONS[language]}`;
/** The language whose main file has this name, or undefined. */
export const mainLanguage = (name) => Object.keys(EXTENSIONS).find((language) => mainName(language).toLowerCase() === name.toLowerCase());
export const languageOf = (name) => LANGUAGES[extensionOf(name)] || "plaintext";
export const canRunFile = (name) => RUNNABLE.has(extensionOf(name));

/** Returns what is wrong with a new name, or null. The server checks the same pattern. */
export function nameProblem(name, otherNames = []) {
  if (name.length > 40 || !/^[A-Za-z0-9_][A-Za-z0-9_-]*\.[A-Za-z0-9]{1,8}$/.test(name)) return "Use letters, numbers, - and _, with an extension. Example: utils.py";
  if (mainLanguage(name)) return `${name} is reserved for the main file.`;
  if (otherNames.some((other) => other.toLowerCase() === name.toLowerCase())) return `${name} already exists.`;
  return null;
}

// ---------- downloads ----------

function save(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

let crcTable;
function crc32(bytes) {
  crcTable ||= Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  let crc = ~0;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

/** A plain, uncompressed zip archive of { name, code } files. */
export function makeZip(files, date = new Date()) {
  const encoder = new TextEncoder();
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const parts = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const { name, code } of files) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(code);
    const common = new DataView(new ArrayBuffer(26)); // the fields both headers share
    [[0, 20], [2, 0x0800], [4, 0], [6, time], [8, day], [22, nameBytes.length], [24, 0]].forEach(([at, v]) => common.setUint16(at, v, true));
    [[10, crc32(data)], [14, data.length], [18, data.length]].forEach(([at, v]) => common.setUint32(at, v, true));
    const local = [new Uint8Array([0x50, 0x4b, 3, 4]), common, nameBytes, data];
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, offset, true);
    const entry = [new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), common, tail, nameBytes];
    parts.push(...local);
    directory.push(...entry);
    offset += local.reduce((n, p) => n + p.byteLength, 0);
    directorySize += entry.reduce((n, p) => n + p.byteLength, 0);
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: "application/zip" });
}

/** One file is saved as it is; several become a zip named after the meeting and the day. */
export function downloadFiles(files, title) {
  if (files.length === 1) return save(new Blob([files[0].code], { type: "text/plain" }), files[0].name);
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  save(makeZip(files), `${title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "files"}-${day}.zip`);
}
