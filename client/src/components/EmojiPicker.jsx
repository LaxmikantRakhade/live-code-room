import { useEffect, useRef, useState } from "react";
import { STICKERS } from "../stickers";
import AnimatedEmoji from "./AnimatedEmoji.jsx";
import { EMOJI_GROUPS, recentEmoji, rememberEmoji } from "../emoji";
import Icon from "./Icon.jsx";

export default function EmojiPicker({ title, onPick, onSticker, onClose }) {
  const [tab, setTab] = useState("emoji");
  const [query, setQuery] = useState("");
  const [recent] = useState(recentEmoji);
  const searchRef = useRef(null);

  useEffect(() => searchRef.current?.focus(), [tab]);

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
      {onSticker && (
        <div className="picker-tabs" role="tablist">
          {["emoji", "stickers"].map((t) => (
            <button type="button" key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {t === "emoji" ? "Emoji" : "Stickers"}
            </button>
          ))}
        </div>
      )}
      <div className="emoji-search">
        <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tab === "emoji" ? "Search emoji" : "Search stickers"} aria-label={tab === "emoji" ? "Search emoji" : "Search stickers"} />
        <button type="button" onClick={onClose} aria-label="Close emoji picker">
          <Icon name="close" />
        </button>
      </div>
      <div className="emoji-list">
        {tab === "stickers" && (
          <div className="sticker-grid">
            {STICKERS.filter((s) => s.text.toLowerCase().includes(words)).map((s) => (
              <button type="button" key={s.id} onClick={() => onSticker(s)}>
                <AnimatedEmoji emoji={s.emoji} size={44} />
                <span>{s.text}</span>
              </button>
            ))}
          </div>
        )}
        {tab === "emoji" && groups.map((group) => (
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
