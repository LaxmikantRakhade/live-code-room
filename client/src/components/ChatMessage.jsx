import { isOnlyEmoji, QUICK_REACTIONS } from "../emoji";
import RichText from "./RichText.jsx";

const ROLE_LABEL = { host: "Host", editor: "Editor" };

const formatTime = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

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

export default function ChatMessage({ message, me, others, reacting, onToggleReacting, onReact, onMoreEmoji, onReply, onEdit, onDelete, onJump }) {
  const mine = message.from === me?.uid;
  const roleLabel = ROLE_LABEL[message.role]; // the role when the message was sent
  const className = ["msg", mine && "mine", roleLabel && `from-${message.role}`].filter(Boolean).join(" ");

  if (message.deleted) {
    return (
      <li id={`msg-${message.id}`} className={className}>
        <span className="who" style={{ color: message.color }}>
          {message.name}
        </span>
        <p className="deleted">This message was deleted</p>
      </li>
    );
  }

  return (
    <li id={`msg-${message.id}`} className={className}>
      <div className="msg-head">
        <span className="who" style={{ color: message.color }}>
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

      {isOnlyEmoji(message.text) ? <div className="text big">{message.text}</div> : <RichText text={message.text} />}
      <Reactions reactions={message.reactions} myUid={me?.uid} onReact={onReact} />

      {reacting && (
        <div className="quick" role="group" aria-label="React">
          {QUICK_REACTIONS.map((emoji) => (
            <button key={emoji} onClick={() => onReact(emoji)} aria-label={`React with ${emoji}`}>
              {emoji}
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
        {mine && <button onClick={onEdit}>Edit</button>}
        {(mine || me?.role === "host") && <button onClick={onDelete}>Delete</button>}
      </div>
    </li>
  );
}
