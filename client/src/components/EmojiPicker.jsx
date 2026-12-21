import { useEffect, useRef, useState } from "react";
import { EMOJI_GROUPS, recentEmoji, rememberEmoji } from "../emoji";

export default function EmojiPicker({ title, onPick, onClose }) {
  const [query, setQuery] = useState("");
  const [recent] = useState(recentEmoji);
  const searchRef = useRef(null);

  useEffect(() => searchRef.current?.focus(), []);

  const words = query.trim().toLowerCase();
  const groups = words
    ? [{ name: "Results", items: EMOJI_GROUPS.flatMap((g) => g.items).filter((i) => i.words.includes(words)) }]
    : [{ name: "Recent", items: recent.map((emoji) => ({ emoji, words: "" })) }, ...EMOJI_GROUPS].filter((g) => g.items.length);

  function pick(emoji) {
    rememberEmoji(emoji);
    onPick(emoji);
  }

  return (
    <div className="emoji-picker" role="dialog" aria-label={title} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="emoji-search">
        <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search emoji" aria-label="Search emoji" />
        <button type="button" onClick={onClose} aria-label="Close emoji picker">
          ✕
        </button>
      </div>
      <div className="emoji-list">
        {groups.map((group) => (
          <section key={group.name}>
            <h4>{group.name}</h4>
            {group.items.length === 0 && <p className="muted small">No emoji found</p>}
            <div className="emoji-grid">
              {group.items.map((i) => (
                <button type="button" key={i.emoji} onClick={() => pick(i.emoji)} title={i.words} aria-label={i.words || i.emoji}>
                  {i.emoji}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
