import { resolvedTheme, updateSettings, useSettings } from "../settings";
import Icon from "./Icon.jsx";

export default function ThemeButton() {
  const dark = resolvedTheme(useSettings()) === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button className="icon-btn" onClick={() => updateSettings({ theme: dark ? "light" : "dark" })} aria-label={label} title={label}>
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  );
}
