// Pure helpers: spotting typing mistakes and reading error positions from program output.
import { correctableWords, knownWords } from "./languageWords.js";

// Real words that are also a swapped keyword ("form" / "from").
const LEAVE_ALONE = new Set(["form", "sing", "dose", "sued", "marge", "pint", "sting", "rage", "sort", "wile", "foat", "stings", "stat", "trow", "tread", "cont"]);

/** Same, for a letter that is missing inside the word ("funtion") or typed twice ("whille"). */
function missingOrDoubledLetter(word, language) {
  const matches = new Set();
  for (const candidate of correctableWords(language)) {
    if (candidate.length < 5 || candidate[0] !== word[0] || candidate.at(-1) !== word.at(-1)) continue;
    const [short, long] = word.length < candidate.length ? [word, candidate] : [candidate, word];
    if (long.length !== short.length + 1) continue;
    for (let i = 1; i < long.length - 1; i++) {
      const doubled = long[i] === long[i - 1] || long[i] === long[i + 1];
      if ((long === candidate || doubled) && long.slice(0, i) + long.slice(i + 1) === short) matches.add(candidate);
    }
  }
  return matches.size === 1 ? [...matches][0] : null; // "cont" could be const or count: leave it
}

/** The word that was meant, when `word` is a likely typing mistake in a keyword or built-in name; else null. */
export function correctWord(word, language) {
  if (word.length < 3 || knownWords(language).has(word) || LEAVE_ALONE.has(word)) return null;
  return swappedLetters(word, language) || missingOrDoubledLetter(word, language);
}

/** Correct spelling when two neighbouring letters of a known word were swapped ("retrun"), else null. */
export function swappedLetters(word, language) {
  const known = knownWords(language);
  if (word.length < 3 || known.has(word) || LEAVE_ALONE.has(word)) return null;
  for (let i = 0; i < word.length - 1; i++) {
    const swapped = word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2);
    if (known.has(swapped)) return swapped;
  }
  return null;
}

/** True when the word at the end of `before` + word is being given as a new name, e.g. "const " or "def ". */
export const isNewName = (before) => /\b(?:let|const|var|function|class|def|for|as|import|int|long|short|float|double|char|bool|boolean|auto|void|unsigned|String|string)[\s*&]+$/.test(before);

/** Names defined or used in the code (not in strings or comments), most useful first. `after` a dot: member names only. */
export function namesInCode(code, language, { members = false, typing = "" } = {}) {
  const comment = language === "python" ? /#.*/g : /\/\/.*|\/\*[\s\S]*?\*\//g;
  const text = code.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, " ").replace(comment, " ");
  const known = members ? knownWords(language) : new Set(correctableWords(language));
  const names = new Map();
  for (const m of text.matchAll(/(\.\s*)?\b([A-Za-z_$][\w$]*)(\s*\()?/g)) {
    const [, dot, name, call] = m;
    if (name.length < 2 || known.has(name) || !!dot !== members) continue;
    const entry = names.get(name) || { name, count: 0, kind: "variable" };
    entry.count++;
    if (call) entry.kind = "function";
    names.set(name, entry);
  }
  for (const m of text.matchAll(/\b(?:class|struct|enum|interface)\s+(\w+)/g)) if (names.has(m[1])) names.get(m[1]).kind = "class";
  // The word being typed is in the code too; it only counts if it is also used elsewhere.
  if (names.get(typing)?.count === 1) names.delete(typing);
  return [...names.values()];
}

/** Edit distance where swapping two neighbouring letters counts as one change. */
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The known word, or word already used in the code, that is closest to `word`. */
export function closestWord(word, language, code) {
  if (word.length < 3 || knownWords(language).has(word)) return null;
  const limit = word.length > 5 ? 2 : 1;
  let best = null;
  let bestDistance = limit + 1;
  const used = new Map();
  for (const w of code.match(/[A-Za-z_]\w*/g) || []) used.set(w, (used.get(w) || 0) + 1);
  const candidates = new Set([...knownWords(language), ...[...used].filter(([, n]) => n > 1).map(([w]) => w)]);
  for (const candidate of candidates) {
    if (candidate === word || Math.abs(candidate.length - word.length) > limit) continue;
    const n = distance(word, candidate);
    if (n < bestDistance) {
      best = candidate;
      bestDistance = n;
    }
  }
  return best;
}

const QUOTED = "['‘\"`]([A-Za-z_]\\w*)['’\"`]";
const DID_YOU_MEAN = new RegExp(`did you mean:? ${QUOTED}`, "i");

/**
 * Finds errors with a position in the program's output.
 * @returns {{ line: number, column: number|null, message: string, warning: boolean, suggestion: string|null }[]}
 */
export function findProblems(language, outputLines) {
  const lines = outputLines.filter((l) => l.type === "error").map((l) => l.text);
  const problems = [];
  const caretColumn = (text) => (/^\s*[\^~]+\s*$/.test(text || "") ? text.search(/[\^~]/) + 1 : null);
  const suggestionIn = (text) => text?.match(DID_YOU_MEAN)?.[1] || null;

  if (language === "c" || language === "cpp") {
    lines.forEach((text) => {
      const m = text.match(/^main\.(?:c|cpp):(\d+):(\d+): (?:fatal )?(error|warning|note): (.*)$/);
      if (!m) return;
      const [, line, column, kind, message] = m;
      if (kind === "note") {
        const last = problems.at(-1);
        if (last && !last.suggestion) last.suggestion = suggestionIn(message);
      } else {
        problems.push({ line: Number(line), column: Number(column), message, warning: kind === "warning", suggestion: suggestionIn(message) });
      }
    });
  } else if (language === "java") {
    lines.forEach((text, i) => {
      const m = text.match(/^Main\.java:(\d+): (error|warning): (.*)$/);
      if (m) problems.push({ line: Number(m[1]), column: caretColumn(lines[i + 2]), message: m[3], warning: m[2] === "warning", suggestion: null });
    });
    const thrown = lines.find((t) => t.startsWith("Exception in thread"));
    const at = lines.map((t) => t.match(/\(Main\.java:(\d+)\)/)).find(Boolean);
    if (thrown && at) problems.push({ line: Number(at[1]), column: null, message: thrown.replace(/^Exception in thread "\w+" /, ""), warning: false, suggestion: null });
  } else if (language === "python") {
    const at = lines.findLastIndex((t) => /File ".*main\.py", line \d+/.test(t));
    const message = lines.findLast((t) => /^\w*(Error|Exception|Interrupt|Iteration)\b/.test(t));
    if (at >= 0 && message) {
      // Python strips the indentation from the code it prints, so the caret column cannot be used directly.
      problems.push({ line: Number(lines[at].match(/line (\d+)/)[1]), column: null, message, warning: false, suggestion: suggestionIn(message) });
    }
  } else if (language === "javascript") {
    const at = lines.findIndex((t) => /main\.js:\d+$/.test(t));
    const message = lines.find((t) => /^(Uncaught )?\w*Error\b/.test(t));
    if (at >= 0 && message) problems.push({ line: Number(lines[at].match(/(\d+)$/)[1]), column: caretColumn(lines[at + 2]), message, warning: false, suggestion: null });
  }
  return problems.slice(0, 50);
}

/** The identifier a message complains about, e.g. pritn in "name 'pritn' is not defined". */
export const wordInMessage = (message) => message.match(new RegExp(QUOTED))?.[1] || message.match(/(\w+) is not defined/)?.[1] || message.match(/package (\w+) does not exist/)?.[1] || null;
