// Personal settings: editor, typing help, accessibility and keyboard shortcuts.
import { useEffect, useRef } from "react";
import { resetSettings, updateSettings, useSettings } from "../settings";
import Icon from "./Icon.jsx";

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const CTRL = isMac ? "Cmd" : "Ctrl";

const SHORTCUTS = [
  [`${CTRL} + Enter`, "Run the code"],
  [`${CTRL} + ,`, "Open these settings"],
  [isMac ? "Cmd + ." : "Ctrl + .", "Fix the error under the cursor"],
  ["F8", "Go to the next error"],
  [isMac ? "Cmd + I" : "Ctrl + Space", "Show suggestions"],
  [`${CTRL} + /`, "Comment or uncomment lines"],
  [`${CTRL} + F`, "Find"],
  [`${isMac ? "Option" : "Alt"} + Up / Down`, "Move lines"],
  [`${CTRL} + D`, "Select the next occurrence"],
  [isMac ? "Ctrl + Shift + M" : "Ctrl + M", "Switch what Tab does in the editor"],
  ["F1", "All editor commands"],
];

function Toggle({ name, label }) {
  const settings = useSettings();
  return (
    <label className="setting">
      <span>{label}</span>
      <input type="checkbox" role="switch" name={name} checked={settings[name]} onChange={(e) => updateSettings({ [name]: e.target.checked })} />
    </label>
  );
}

function Choice({ name, label, options }) {
  const settings = useSettings();
  const index = options.findIndex(([value]) => value === settings[name]);
  return (
    <label className="setting">
      <span>{label}</span>
      <select name={name} value={index} onChange={(e) => updateSettings({ [name]: options[Number(e.target.value)][0] })}>
        {options.map(([value, text], i) => (
          <option key={value} value={i}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function SettingsPanel({ onClose }) {
  const panelRef = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    panelRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="overlay" onClick={onClose}>
      <section ref={panelRef} tabIndex={-1} className="panel settings" role="dialog" aria-modal="true" aria-labelledby="my-settings-title" onClick={(e) => e.stopPropagation()}>
        <header className="panel-head">
          <h2 id="my-settings-title">Settings</h2>
          <button onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>

        <h3>Appearance</h3>
        <Choice name="theme" label="Theme" options={[["system", "Match my device"], ["light", "Light"], ["dark", "Dark"]]} />
        <Toggle name="highContrast" label="High contrast" />

        <h3>Accessibility</h3>
        <Choice name="uiScale" label="Text size" options={[[0.9, "Small"], [1, "Normal"], [1.15, "Large"], [1.3, "Extra large"]]} />
        <Toggle name="textSpacing" label="Wider text spacing" />
        <Toggle name="reduceMotion" label="Reduce motion" />
        <Toggle name="screenReader" label="Screen reader mode" />
        <Toggle name="tabMovesFocus" label="Tab key moves to the next control" />

        <h3>Typing help</h3>
        <Toggle name="autoCorrect" label="Auto-correct keywords" />
        <Toggle name="suggestions" label="Suggestions while typing" />
        <Toggle name="acceptOnEnter" label="Enter accepts a suggestion" />
        <Toggle name="autoClose" label="Close brackets and quotes" />
        <Toggle name="showErrors" label="Underline errors after a run" />
        <Toggle name="spellCheck" label="Check spelling in chat" />

        <h3>Editor</h3>
        <Choice name="fontSize" label="Font size" options={[12, 13, 14, 16, 18, 20, 24, 28].map((n) => [n, `${n} px`])} />
        <Choice name="tabSize" label="Indent size" options={[[0, "Automatic"], [2, "2 spaces"], [4, "4 spaces"], [8, "8 spaces"]]} />
        <Choice name="lineNumbers" label="Line numbers" options={[["on", "On"], ["relative", "Relative"], ["off", "Off"]]} />
        <Choice name="cursorStyle" label="Cursor" options={[["line", "Line"], ["block", "Block"], ["underline", "Underline"]]} />
        <Toggle name="wordWrap" label="Wrap long lines" />
        <Toggle name="bracketColors" label="Colour matching brackets" />
        <Toggle name="minimap" label="Minimap" />

        <h3>Keyboard shortcuts</h3>
        <dl className="shortcuts">
          {SHORTCUTS.map(([keys, action]) => (
            <div key={keys}>
              <dt>
                <kbd>{keys}</kbd>
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
        <button onClick={resetSettings}>Reset to defaults</button>
      </section>
    </div>
  );
}
