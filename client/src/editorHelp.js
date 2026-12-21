// VS Code style help in the editor: suggestions, auto-correction, error underlines and quick fixes.
import monaco from "./monaco";
import { LANGUAGE_WORDS } from "./languageWords";
import { getSettings } from "./settings";
import { closestWord, correctWord, findProblems, isNewName, namesInCode, wordInMessage } from "./typingHelp";

const OWNER = "run";
const { CompletionItemKind: Kind, CompletionItemInsertTextRule: Rule } = monaco.languages;

const OWN_KIND = { variable: Kind.Variable, function: Kind.Function, class: Kind.Class };

/** The code of this file and of the other opened files in the same language. */
const openCode = (model) =>
  [model, ...monaco.editor.getModels().filter((m) => m !== model && m.getLanguageId() === model.getLanguageId())].map((m) => m.getValue()).join("\n");

for (const [language, { keywords, builtins, members, snippets }] of Object.entries(LANGUAGE_WORDS)) {
  monaco.languages.registerCompletionItemProvider(language, {
    triggerCharacters: ["."],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
      const before = model.getLineContent(position.lineNumber).slice(0, word.startColumn - 1);
      const item = (kind, sortText) => (label) => ({ label, kind, insertText: label, range, sortText: sortText + label });

      const dot = before.match(/(\w*)[)\]"'`]*\.$/);
      if (dot) {
        const list = Object.hasOwn(members, dot[1]) ? members[dot[1]] : /^\d+$/.test(dot[1]) ? [] : members["*"];
        const own = /^\d+$/.test(dot[1]) ? [] : namesInCode(openCode(model), language, { members: true, typing: word.word });
        return { suggestions: [...list.map(item(Kind.Method, "1")), ...own.map(({ name }) => item(Kind.Property, "0")(name))] };
      }
      return {
        suggestions: [
          ...namesInCode(openCode(model), language, { typing: word.word }).map(({ name, kind }) => item(OWN_KIND[kind], "0")(name)),
          ...Object.entries(snippets).map(([label, [detail, insertText]]) => ({
            label,
            detail,
            insertText,
            insertTextRules: Rule.InsertAsSnippet,
            kind: Kind.Snippet,
            range,
            sortText: `1${label}`,
          })),
          ...keywords.map(item(Kind.Keyword, "1")),
          ...builtins.map(item(Kind.Function, "2")),
        ],
      };
    },
  });
}

/** The word that should replace the marked one, or null. */
function fixFor(model, marker) {
  const wrong = model.getValueInRange(marker);
  if (!/^\w+$/.test(wrong)) return null;
  const right = typeof marker.code === "string" && marker.code ? marker.code : closestWord(wrong, model.getLanguageId(), model.getValue());
  return right === wrong ? null : right;
}

/** The current errors for the list under the editor. */
export function listProblems(model) {
  return monaco.editor.getModelMarkers({ owner: OWNER, resource: model.uri }).map((m) => ({ line: m.startLineNumber, message: m.message, fix: fixFor(model, m), marker: m }));
}

export const onProblemsChange = (listener) => monaco.editor.onDidChangeMarkers(listener);

export function goToProblem(editor, { marker }) {
  editor.setPosition({ lineNumber: marker.startLineNumber, column: marker.startColumn });
  editor.revealLineInCenter(marker.startLineNumber);
  editor.focus();
}

export function applyFix(editor, problem) {
  editor.pushUndoStop();
  editor.executeEdits("quick-fix", [{ range: monaco.Range.lift(problem.marker), text: problem.fix }]);
  editor.pushUndoStop();
  editor.focus();
}

const quickFixes = () => ({
  provideCodeActions(model, _range, context) {
    const actions = [];
    for (const marker of context.markers) {
      const right = fixFor(model, marker);
      if (!right) continue;
      actions.push({
        title: `Change to '${right}'`,
        kind: "quickfix",
        diagnostics: [marker],
        isPreferred: true,
        edit: { edits: [{ resource: model.uri, versionId: model.getVersionId(), textEdit: { range: monaco.Range.lift(marker), text: right } }] },
      });
    }
    return { actions, dispose() {} };
  },
});

/** Underlines the errors found in a run's output. */
export function showProblems(model, language, outputLines) {
  const markers = findProblems(language, outputLines)
    .filter((p) => p.line >= 1 && p.line <= model.getLineCount())
    .map((p) => {
      const content = model.getLineContent(p.line);
      const named = wordInMessage(p.message);
      const namedAt = named ? content.search(new RegExp(`\\b${named}\\b`)) + 1 : 0;
      const word = model.getWordAtPosition({ lineNumber: p.line, column: namedAt || p.column || 1 });
      const useWord = word && (namedAt || p.column);
      return {
        severity: p.warning ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error,
        message: p.message,
        code: p.suggestion || undefined,
        startLineNumber: p.line,
        endLineNumber: p.line,
        startColumn: useWord ? word.startColumn : model.getLineFirstNonWhitespaceColumn(p.line) || 1,
        endColumn: useWord ? word.endColumn : model.getLineMaxColumn(p.line),
      };
    });
  monaco.editor.setModelMarkers(model, OWNER, markers);
}

export const clearProblems = () => monaco.editor.removeAllMarkers(OWNER);

/** An error disappears once its line is edited; errors below move with their code. */
export function trackProblems(model) {
  return model.onDidChangeContent((e) => {
    let markers = monaco.editor.getModelMarkers({ owner: OWNER, resource: model.uri });
    if (!markers.length) return;
    for (const { range, text } of e.changes) {
      const added = text.split("\n").length - 1 - (range.endLineNumber - range.startLineNumber);
      markers = markers
        .filter((m) => m.startLineNumber < range.startLineNumber || m.startLineNumber > range.endLineNumber)
        .map((m) => (m.startLineNumber > range.endLineNumber ? { ...m, startLineNumber: m.startLineNumber + added, endLineNumber: m.endLineNumber + added } : m));
    }
    monaco.editor.setModelMarkers(model, OWNER, markers);
  });
}

function insideTextOrComment(model, line, column) {
  const text = model.getValueInRange(new monaco.Range(1, 1, line, column));
  const last = monaco.editor.tokenize(text, model.getLanguageId()).at(-1);
  const token = last?.findLast((t) => t.offset < column - 1);
  return /comment|string/.test(token?.type || "");
}

/** Fixes typing mistakes in keywords as soon as the word is finished. Undo restores what was typed. */
function autoCorrect(editor) {
  const undone = new Set(); // words the person put back with undo: do not change them again
  const corrected = new Map();
  const undo = editor.onDidChangeModelContent((e) => {
    if (!e.isUndoing) return;
    for (const { text } of e.changes) if (corrected.has(text)) undone.add(text);
  });
  const typing = editor.onDidType((typed) => {
    if (!getSettings().autoCorrect || !/^[\s(){}[\];:,.<>=+\-*/!"']/.test(typed)) return;
    const model = editor.getModel();
    const cursor = editor.getPosition();
    if (!model || editor.getSelections().length > 1) return;
    const newLine = /^\r?\n/.test(typed);
    const line = newLine ? cursor.lineNumber - 1 : cursor.lineNumber;
    if (line < 1) return;
    const end = newLine ? model.getLineMaxColumn(line) : cursor.column - 1;
    const before = model.getLineContent(line).slice(0, end - 1);
    const word = before.match(/[A-Za-z_]\w*$/)?.[0];
    const right = word && !undone.has(word) && correctWord(word, model.getLanguageId());
    if (!right || isNewName(before.slice(0, -word.length)) || insideTextOrComment(model, line, end)) return;
    if (model.getValue().match(new RegExp(`\\b${word}\\b`, "g")).length > 1) return; // used elsewhere: probably a name
    editor.pushUndoStop();
    editor.executeEdits("auto-correct", [{ range: new monaco.Range(line, end - word.length, line, end), text: right }]);
    editor.pushUndoStop();
    corrected.set(word, right);
  });
  return {
    dispose() {
      undo.dispose();
      typing.dispose();
    },
  };
}

/**
 * Monaco decides whether quick fixes are available when providers change, and skips read-only editors.
 * Registering again when the editor becomes editable makes it look again.
 */
function offerQuickFixes(editor) {
  const register = () => Object.keys(LANGUAGE_WORDS).map((language) => monaco.languages.registerCodeActionProvider(language, quickFixes()));
  let providers = register();
  const listener = editor.onDidChangeConfiguration((e) => {
    if (!e.hasChanged(monaco.editor.EditorOption.readOnly)) return;
    providers.forEach((p) => p.dispose());
    providers = register();
  });
  return {
    dispose() {
      listener.dispose();
      providers.forEach((p) => p.dispose());
    },
  };
}

export function attachEditorHelp(editor) {
  const parts = [autoCorrect(editor), offerQuickFixes(editor)];
  return () => parts.forEach((p) => p.dispose());
}
