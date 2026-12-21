// VS Code style help in the editor: suggestions, auto-correction, error underlines and quick fixes.
import monaco from "./monaco";
import { LANGUAGE_WORDS } from "./languageWords";
import { getSettings } from "./settings";
import { closestWord, findProblems, swappedLetters, wordInMessage } from "./typingHelp";

const OWNER = "run";
const { CompletionItemKind: Kind, CompletionItemInsertTextRule: Rule } = monaco.languages;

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
        return { suggestions: list.map(item(Kind.Method, "1")) };
      }
      return {
        suggestions: [
          ...Object.entries(snippets).map(([label, [detail, insertText]]) => ({
            label,
            detail,
            insertText,
            insertTextRules: Rule.InsertAsSnippet,
            kind: Kind.Snippet,
            range,
            sortText: `0${label}`,
          })),
          ...keywords.map(item(Kind.Keyword, "1")),
          ...builtins.map(item(Kind.Function, "2")),
        ],
      };
    },
  });
}

const quickFixes = (language) => ({
  provideCodeActions(model, _range, context) {
    const actions = [];
    for (const marker of context.markers) {
      const wrong = model.getValueInRange(marker);
      const right = typeof marker.code === "string" && marker.code ? marker.code : closestWord(wrong, language, model.getValue());
      if (!/^\w+$/.test(wrong) || !right || right === wrong) continue;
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

export const clearProblems = (model) => monaco.editor.setModelMarkers(model, OWNER, []);

/** An error disappears once its line is edited; errors below move with their code. */
function trackProblems(model) {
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

/** Fixes swapped letters in keywords as soon as the word is finished. Undo restores what was typed. */
function autoCorrect(editor) {
  return editor.onDidType((typed) => {
    if (!getSettings().autoCorrect || !/^[\s(){}[\];:,.<>=+\-*/!"']/.test(typed)) return;
    const model = editor.getModel();
    const cursor = editor.getPosition();
    if (!model || editor.getSelections().length > 1) return;
    const newLine = /^\r?\n/.test(typed);
    const line = newLine ? cursor.lineNumber - 1 : cursor.lineNumber;
    if (line < 1) return;
    const end = newLine ? model.getLineMaxColumn(line) : cursor.column - 1;
    const word = model.getLineContent(line).slice(0, end - 1).match(/[A-Za-z_]\w*$/)?.[0];
    const right = word && swappedLetters(word, model.getLanguageId());
    if (!right || insideTextOrComment(model, line, end)) return;
    if (model.getValue().match(new RegExp(`\\b${word}\\b`, "g")).length > 1) return; // used elsewhere: probably a name
    editor.pushUndoStop();
    editor.executeEdits("auto-correct", [{ range: new monaco.Range(line, end - word.length, line, end), text: right }]);
    editor.pushUndoStop();
  });
}

/**
 * Monaco decides whether quick fixes are available when providers change, and skips read-only editors.
 * Registering again when the editor becomes editable makes it look again.
 */
function offerQuickFixes(editor) {
  const register = () => Object.keys(LANGUAGE_WORDS).map((language) => monaco.languages.registerCodeActionProvider(language, quickFixes(language)));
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
  const parts = [autoCorrect(editor), trackProblems(editor.getModel()), offerQuickFixes(editor)];
  return () => parts.forEach((p) => p.dispose());
}
