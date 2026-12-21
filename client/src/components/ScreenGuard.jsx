// Used when the host does not allow screenshots. A web page cannot block the operating system's capture
// tools, so this makes them less useful: the room is hidden when a screenshot shortcut is pressed or the
// window loses focus, and a faint watermark names the person looking at the screen.
import { useEffect, useState } from "react";

const CAPTURE_KEYS = new Set(["3", "4", "5", "#", "$", "%", "s"]); // macOS Cmd+Shift+3/4/5, Windows Win+Shift+S

const escapeXml = (s) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

function watermark(name) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="190"><text x="20" y="120" transform="rotate(-24 160 95)" fill="#888" fill-opacity=".22" font-family="sans-serif" font-size="20">${escapeXml(name)}</text></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export default function ScreenGuard({ name }) {
  const [unfocused, setUnfocused] = useState(false);
  const [captureKey, setCaptureKey] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      const modifiers = e.metaKey && e.shiftKey;
      if (e.key === "PrintScreen" || (modifiers && (e.key === "Meta" || e.key === "Shift" || CAPTURE_KEYS.has(e.key.toLowerCase())))) setCaptureKey(true);
      else if (modifiers) setCaptureKey(false); // an ordinary shortcut such as redo
    };
    const onKeyUp = (e) => {
      if (e.key !== "PrintScreen") return;
      setCaptureKey(true);
      navigator.clipboard?.writeText("").catch(() => {});
    };
    const onBlur = () => setUnfocused(true);
    const onFocus = () => setUnfocused(false);
    const onVisibility = () => setUnfocused(document.hidden || !document.hasFocus());

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    document.body.classList.add("no-print");
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      document.body.classList.remove("no-print");
    };
  }, []);

  return (
    <>
      <div className="watermark" style={{ backgroundImage: watermark(name) }} aria-hidden="true" />
      {(unfocused || captureKey) && (
        <button
          className="screen-hidden"
          onClick={() => {
            setUnfocused(false);
            setCaptureKey(false);
          }}
        >
          <b>Screenshots are not allowed in this meeting</b>
          <span>Click to continue</span>
        </button>
      )}
    </>
  );
}
