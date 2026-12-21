// Personal preferences. They are kept in this browser and never affect other people in the room.
import { useSyncExternalStore } from "react";
import { storage } from "./storage";

const KEY = "lcr-settings";

export const DEFAULTS = Object.freeze({
  // editor
  theme: "system", // system, light or dark: the whole app, including the editor
  fontSize: 14,
  tabSize: 0, // 0 = the usual size for the language
  wordWrap: false,
  minimap: false,
  lineNumbers: "on",
  cursorStyle: "line",
  bracketColors: true,
  // typing help
  suggestions: true,
  acceptOnEnter: true,
  autoClose: true,
  autoCorrect: true,
  showErrors: true,
  spellCheck: true,
  // accessibility
  uiScale: 1,
  highContrast: matchMedia("(prefers-contrast: more)").matches,
  reduceMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
  textSpacing: false,
  screenReader: false,
  tabMovesFocus: false,
});

/** The theme used to be a setting of the editor only. */
const OLD_THEMES = {
  vs: { theme: "light" },
  "hc-black": { theme: "dark", highContrast: true },
  "hc-light": { theme: "light", highContrast: true },
};

const systemLight = matchMedia("(prefers-color-scheme: light)");
/** "light" or "dark" */
export const resolvedTheme = (s) => (s.theme === "system" ? (systemLight.matches ? "light" : "dark") : s.theme);
export function editorTheme(s) {
  const light = resolvedTheme(s) === "light";
  if (s.highContrast) return light ? "hc-light" : "hc-black";
  return light ? "room-light" : "room-dark";
}

function read() {
  try {
    const saved = JSON.parse(storage.get(KEY)) || {};
    if (saved.theme in OLD_THEMES) Object.assign(saved, OLD_THEMES[saved.theme]);
    // Keep only known settings of the right type, so an old or damaged value cannot break the page.
    return { ...DEFAULTS, ...Object.fromEntries(Object.entries(saved).filter(([k, v]) => k in DEFAULTS && typeof v === typeof DEFAULTS[k])) };
  } catch {
    return { ...DEFAULTS };
  }
}

let current = read();
const listeners = new Set();

function applyToPage() {
  const root = document.documentElement;
  root.dataset.theme = resolvedTheme(current);
  root.toggleAttribute("data-high-contrast", current.highContrast);
  root.toggleAttribute("data-reduce-motion", current.reduceMotion);
  root.toggleAttribute("data-text-spacing", current.textSpacing);
  root.style.setProperty("--ui-scale", current.uiScale);
}
applyToPage();
systemLight.addEventListener("change", () => {
  current = { ...current }; // a new object, so components notice
  applyToPage();
  listeners.forEach((l) => l());
});

function replace(next) {
  current = next;
  // Store only what differs from the defaults, so system preferences keep working.
  storage.set(KEY, JSON.stringify(Object.fromEntries(Object.entries(current).filter(([k, v]) => v !== DEFAULTS[k]))));
  applyToPage();
  listeners.forEach((l) => l());
}

export const getSettings = () => current;
export const updateSettings = (patch) => replace({ ...current, ...patch });
export const resetSettings = () => replace({ ...DEFAULTS });

export function useSettings() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

/** Two spaces is the convention for JavaScript, four for the other languages. */
export const indentSize = (settings, language) => settings.tabSize || (language === "javascript" ? 2 : 4);

/** Monaco options for the given preferences. */
export function editorOptions(s, { readOnly }) {
  return {
    readOnly,
    fontSize: s.fontSize,
    wordWrap: s.wordWrap ? "on" : "off",
    minimap: { enabled: s.minimap },
    lineNumbers: s.lineNumbers,
    cursorStyle: s.cursorStyle,
    quickSuggestions: { other: s.suggestions, comments: false, strings: false },
    wordBasedSuggestions: "off", // names from the code come from our own provider
    suggestOnTriggerCharacters: s.suggestions,
    acceptSuggestionOnEnter: s.acceptOnEnter ? "on" : "off",
    autoClosingBrackets: s.autoClose ? "languageDefined" : "never",
    autoClosingQuotes: s.autoClose ? "languageDefined" : "never",
    autoSurround: s.autoClose ? "languageDefined" : "never",
    renderValidationDecorations: s.showErrors ? "on" : "off",
    accessibilitySupport: s.screenReader ? "on" : "auto",
    tabFocusMode: s.tabMovesFocus,
    cursorBlinking: s.reduceMotion ? "solid" : "blink",
    smoothScrolling: !s.reduceMotion,
    autoIndent: "full",
    scrollBeyondLastLine: false,
    automaticLayout: true,
    fixedOverflowWidgets: true,
  };
}
