import { isOnlyEmoji, QUICK_REACTIONS, splitEmoji } from "../emoji";
import { findSticker } from "../stickers";
import AnimatedEmoji from "./AnimatedEmoji.jsx";
import Poll from "./Poll.jsx";
import RichText from "./RichText.jsx";

const ROLE_LABEL = { host: "Host", editor: "Editor" };

const formatTime = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function Body({ message, me, roomId }) {
  if (message.poll) return <Poll message={message} me={me} />;
  if (message.image) return <img className="my-sticker-image" src={`/stickers/${roomId}/${message.image}`} alt={message.text || "Sticker"} width="140" height="140" />;
  const sticker = message.sticker && findSticker(message.sticker);
  if (sticker) {
    return (
      <div className="sticker">
        <AnimatedEmoji emoji={sticker.emoji} size={96} />
        <span>{sticker.text}</span>
      </div>
    );
  }
  if (!isOnlyEmoji(message.text)) return <RichText text={message.text} />;
  const emoji = splitEmoji(message.text);
  return (
    <div className="text big">
      {emoji.map((e, i) => (
        <AnimatedEmoji key={i} emoji={e} size={emoji.length === 1 ? 72 : 46} />
      ))}
    </div>
  );
}

function Ticks({ message, others }) {
  const readers = others.filter((u) => u.readSeq >= message.seq);
  const seenByAll = others.length > 0 && readers.length === others.length;
  const label = readers.length ? `Seen by ${readers.map((u) => u.name).join(", ")}` : "Sent";
  return (
    <span className={`ticks ${seenByAll ? "seen" : ""}`} role="img" aria-label={label} title={label}>
      {readers.length ? "✓✓" : "✓"}
    </span>
  );
}

function Reactions({ reactions, myUid, onReact }) {
  const counts = new Map();
  for (const [uid, { emoji, name }] of Object.entries(reactions)) {
    const entry = counts.get(emoji) || { names: [], mine: false };
    entry.names.push(uid === myUid ? "You" : name);
    entry.mine ||= uid === myUid;
    counts.set(emoji, entry);
  }
  if (!counts.size) return null;
  return (
    <div className="reactions">
      {[...counts].map(([emoji, { names, mine }]) => (
        <button key={emoji} className={mine ? "on" : ""} aria-pressed={mine} title={names.join(", ")} aria-label={`${emoji} from ${names.join(", ")}`} onClick={() => onReact(emoji)}>
          {emoji} {names.length > 1 && names.length}
        </button>
      ))}
    </div>
  );
}

export default function ChatMessage({ message, me, roomId, others, reacting, onToggleReacting, onReact, onMoreEmoji, onReply, onEdit, onDelete, onJump }) {
  const mine = message.from === me?.uid;
  const roleLabel = ROLE_LABEL[message.role]; // the role when the message was sent
  const className = ["msg", mine && "mine", roleLabel && `from-${message.role}`].filter(Boolean).join(" ");

  if (message.deleted) {
    return (
      <li id={`msg-${message.id}`} className={className}>
        <span className="who" style={{ "--c": message.color }}>
          {message.name}
        </span>
        <p className="deleted">This message was deleted</p>
      </li>
    );
  }

  return (
    <li id={`msg-${message.id}`} className={className}>
      <div className="msg-head">
        <span className="who" style={{ "--c": message.color }}>
          {message.name}
          {roleLabel && <span className={`badge ${message.role}`}>{roleLabel}</span>}
        </span>
        <span className="when">
          {formatTime(message.time)}
          {message.edited && " · edited"} {mine && <Ticks message={message} others={others} />}
        </span>
      </div>

      {message.replyTo && (
        <button className="quote" onClick={() => onJump(message.replyTo.id)}>
          <b>{message.replyTo.name}</b>
          <span>{message.replyTo.text}</span>
        </button>
      )}

      <Body message={message} me={me} roomId={roomId} />
      <Reactions reactions={message.reactions} myUid={me?.uid} onReact={onReact} />

      {reacting && (
        <div className="quick" role="group" aria-label="React">
          {QUICK_REACTIONS.map((emoji) => (
            <button key={emoji} onClick={() => onReact(emoji)} aria-label={`React with ${emoji}`}>
              <AnimatedEmoji emoji={emoji} size={26} />
            </button>
          ))}
          <button onClick={onMoreEmoji} aria-label="More emoji">
            +
          </button>
        </div>
      )}

      <div className="msg-actions">
        <button onClick={onToggleReacting} aria-expanded={reacting}>
          React
        </button>
        <button onClick={onReply}>Reply</button>
        {mine && !message.sticker && !message.image && !message.poll && <button onClick={onEdit}>Edit</button>}
        {(mine || me?.role === "host") && <button onClick={onDelete}>Delete</button>}
      </div>
    </li>
  );
}
