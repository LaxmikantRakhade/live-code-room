// Bundles Monaco with the app instead of loading it from a CDN (works offline and under a strict CSP).
// The full "monaco-editor" package ships ~80 languages plus TypeScript/CSS/HTML/JSON services (4.5 MB).
// We only need five languages, so we import the editor core, the features we use and four tokenizers.
import * as monaco from "monaco-editor/esm/vs/editor/editor.api.js";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker.js?worker";
import { loader } from "@monaco-editor/react";

// Editor features
import "monaco-editor/esm/vs/editor/browser/coreCommands.js";
import "monaco-editor/esm/vs/editor/browser/widget/codeEditor/codeEditorWidget.js";
import "monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon.css";
import "monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon-modifiers.css";
import "monaco-editor/esm/vs/editor/contrib/bracketMatching/browser/bracketMatching.js";
import "monaco-editor/esm/vs/editor/contrib/clipboard/browser/clipboard.js";
import "monaco-editor/esm/vs/editor/contrib/codeAction/browser/codeActionContributions.js"; // light bulb
import "monaco-editor/esm/vs/editor/contrib/gotoError/browser/gotoError.js"; // F8
import "monaco-editor/esm/vs/editor/contrib/toggleTabFocusMode/browser/toggleTabFocusMode.js";
import "monaco-editor/esm/vs/editor/contrib/comment/browser/comment.js"; // Ctrl+/
import "monaco-editor/esm/vs/editor/contrib/contextmenu/browser/contextmenu.js";
import "monaco-editor/esm/vs/editor/contrib/cursorUndo/browser/cursorUndo.js";
import "monaco-editor/esm/vs/editor/contrib/find/browser/findController.js"; // Ctrl+F
import "monaco-editor/esm/vs/editor/contrib/folding/browser/folding.js";
import "monaco-editor/esm/vs/editor/contrib/fontZoom/browser/fontZoom.js";
import "monaco-editor/esm/vs/editor/contrib/format/browser/formatActions.js";
import "monaco-editor/esm/vs/editor/contrib/hover/browser/hoverContribution.js";
import "monaco-editor/esm/vs/editor/contrib/indentation/browser/indentation.js";
import "monaco-editor/esm/vs/editor/contrib/linesOperations/browser/linesOperations.js"; // Alt+Up/Down
import "monaco-editor/esm/vs/editor/contrib/multicursor/browser/multicursor.js";
import "monaco-editor/esm/vs/editor/contrib/readOnlyMessage/browser/contribution.js"; // "read-only" hint for viewers
import "monaco-editor/esm/vs/editor/contrib/smartSelect/browser/smartSelect.js";
import "monaco-editor/esm/vs/editor/contrib/snippet/browser/snippetController2.js";
import "monaco-editor/esm/vs/editor/contrib/suggest/browser/suggestController.js"; // word-based suggestions
import "monaco-editor/esm/vs/editor/contrib/tokenization/browser/tokenization.js";
import "monaco-editor/esm/vs/editor/contrib/wordHighlighter/browser/wordHighlighter.js";
import "monaco-editor/esm/vs/editor/contrib/wordOperations/browser/wordOperations.js";
import "monaco-editor/esm/vs/editor/standalone/browser/quickAccess/standaloneGotoLineQuickAccess.js"; // Ctrl+G
import "monaco-editor/esm/vs/editor/standalone/browser/quickAccess/standaloneCommandsQuickAccess.js"; // F1
import "monaco-editor/esm/vs/editor/common/standaloneStrings.js";

// Syntax highlighting for our languages only. The cpp definition registers both "c" and "cpp".
import "monaco-editor/esm/vs/languages/definitions/cpp/register.js";
import "monaco-editor/esm/vs/languages/definitions/java/register.js";
import "monaco-editor/esm/vs/languages/definitions/python/register.js";
import "monaco-editor/esm/vs/languages/definitions/javascript/register.js";

// Background work (word suggestions, diffing) runs in a web worker so the UI stays responsive.
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

// Same backgrounds as the rest of the page.
monaco.editor.defineTheme("room-dark", {
  base: "vs-dark",
  inherit: true,
  rules: [],
  colors: { "editor.background": "#12151d", "editorGutter.background": "#12151d", "editor.lineHighlightBorder": "#1f2430", "editorLineNumber.foreground": "#737b8f" },
});
monaco.editor.defineTheme("room-light", {
  base: "vs",
  inherit: true,
  rules: [],
  colors: { "editor.background": "#ffffff", "editor.lineHighlightBorder": "#e6eaf2", "editorLineNumber.foreground": "#667085" },
});

// Monaco cancels unfinished work by rejecting promises; some browsers report that as an error.
window.addEventListener("unhandledrejection", (e) => {
  if (e.reason?.name === "Canceled") e.preventDefault();
});

loader.config({ monaco }); // Make @monaco-editor/react use this bundled instance.
export default monaco;
