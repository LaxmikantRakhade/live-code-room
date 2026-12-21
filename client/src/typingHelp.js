// Pure helpers: spotting typing mistakes and reading error positions from program output.
import { knownWords } from "./languageWords.js";

// Real words that are also a swapped keyword ("form" / "from").
const LEAVE_ALONE = new Set(["form", "sing", "dose", "sued", "marge"]);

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
