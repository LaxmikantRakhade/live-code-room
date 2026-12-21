// Room chat: emoji, stickers, polls, replies, reactions, editing, deleting and read receipts.
import { useEffect, useRef, useState } from "react";
import { uploadSticker } from "../customStickers";
import { useSettings } from "../settings";
import { socket } from "../socket";
import ChatMessage from "./ChatMessage.jsx";
import EmojiPicker from "./EmojiPicker.jsx";
import Icon from "./Icon.jsx";
import PollForm from "./PollForm.jsx";
import StickerMaker from "./StickerMaker.jsx";

const MAX_CHARS = 1000;
const EDIT_MINUTES = 15; // enforced by the server

export default function Chat({ roomId, uploadKey, messages, me, users, hidden, onUnread, onError }) {
  const { spellCheck } = useSettings();
  const [text, setText] = useState("");
  const [typing, setTyping] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);
  const [reactingId, setReactingId] = useState(null); // message whose quick reactions are open
  const [picker, setPicker] = useState(null); // null, "text", or the id of the message to react to
  const [maker, setMaker] = useState(null); // null, "poll" or "sticker"
  const [atBottom, setAtBottom] = useState(true);
  const [onScreen, setOnScreen] = useState(false);
  const [pageVisible, setPageVisible] = useState(!document.hidden);
  const [readSeq, setReadSeq] = useState(0);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const lastTypingSent = useRef(0);

  const last = messages.at(-1);
  const others = users.filter((u) => u.uid !== me?.uid);
  const reading = atBottom && onScreen && pageVisible;
  const latestSeq = last?.seq ?? 0;
  if (reading && readSeq !== latestSeq) setReadSeq(latestSeq);
  const unread = messages.filter((m) => !m.system && m.from !== me?.uid && m.seq > readSeq).length;

  useEffect(() => onUnread(unread), [unread, onUnread]);

  const scrollToBottom = () => listRef.current?.scrollTo({ top: listRef.current.scrollHeight });

  // Follow new messages, but leave people alone while they read older ones.
  const lastIsMine = !!last && last.from === me?.uid;
  useEffect(() => {
    if (atBottom || lastIsMine) scrollToBottom();
  }, [last?.id, hidden]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (reading && latestSeq) socket.emit("chat-read", latestSeq);
  }, [reading, latestSeq, me?.id]);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.3 });
    observer.observe(listRef.current);
    const onVisibility = () => setPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    let timeout;
    const onTyping = (who) => {
      setTyping(who);
      clearTimeout(timeout);
      timeout = setTimeout(() => setTyping(""), 2000);
    };
    socket.on("typing", onTyping);
    return () => {
      socket.off("typing", onTyping);
      clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    const el = inputRef.current;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 130)}px`;
  }, [text]);

  function onScroll() {
    const el = listRef.current;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
  }

  function onChange(e) {
    setText(e.target.value);
    if (!editing && Date.now() - lastTypingSent.current > 1500) {
      socket.emit("typing");
      lastTypingSent.current = Date.now();
    }
  }

  function reset() {
    if (editing) setText("");
    setEditing(null);
    setReplyTo(null);
  }

  function send(e) {
    e?.preventDefault();
    if (!text.trim()) return;
    if (editing) socket.emit("chat-edit", { id: editing.id, text });
    else socket.emit("chat", { text, replyTo: replyTo?.id });
    setText("");
    setEditing(null);
    setReplyTo(null);
    setPicker(null);
    inputRef.current?.focus();
  }

  function onKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e);
    else if (e.key === "Escape") reset();
  }

  function react(id, emoji) {
    socket.emit("chat-react", { id, emoji });
    setReactingId(null);
    setPicker(null);
  }

  function sendSticker(sticker) {
    sendSpecial({ text: sticker.text, sticker: sticker.id });
  }

  /** Resolves with an error message, or undefined when it was sent. */
  async function sendMySticker({ dataUrl, caption }) {
    const res = await uploadSticker(roomId, uploadKey, dataUrl);
    if (res.error || !res.id) return res.error || "The sticker could not be sent.";
    sendSpecial({ text: caption, image: res.id });
  }

  function sendSpecial(message) {
    socket.emit("chat", { ...message, replyTo: replyTo?.id });
    setReplyTo(null);
    setPicker(null);
    setMaker(null);
  }

  function open(what) {
    setPicker(null);
    setMaker(maker === what ? null : what);
  }

  function insertEmoji(emoji) {
    const el = inputRef.current;
    const start = el.selectionStart ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(el.selectionEnd ?? start);
    if (next.length > MAX_CHARS) return;
    setText(next);
    requestAnimationFrame(() => el.setSelectionRange(start + emoji.length, start + emoji.length));
  }

  function startReply(message) {
    if (editing) setText("");
    setEditing(null);
    setReplyTo(message);
    inputRef.current?.focus();
  }

  function startEdit(message) {
    if (Date.now() - message.time > EDIT_MINUTES * 60_000) {
      window.alert(`Messages can only be edited within ${EDIT_MINUTES} minutes.`);
      return;
    }
    setReplyTo(null);
    setEditing(message);
    setText(message.text);
    inputRef.current?.focus();
  }

  function remove(message) {
    if (!window.confirm("Delete this message for everyone?")) return;
    socket.emit("chat-delete", { id: message.id });
    if (editing?.id === message.id || replyTo?.id === message.id) reset();
  }

  function jumpTo(id) {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 1200);
  }

  const context = editing || replyTo;

  return (
    <aside className="chat" aria-label="Chat" hidden={hidden}>
      <h2>Chat</h2>
      <ul ref={listRef} onScroll={onScroll} aria-live="polite" tabIndex={0} aria-label="Messages">
        {messages.length === 0 && <li className="muted">No messages yet</li>}
        {messages.map((m) =>
          m.system ? (
            <li key={m.id} className="system">
              {m.text}
            </li>
          ) : (
            <ChatMessage
              key={m.id}
              message={m}
              me={me}
              roomId={roomId}
              others={others}
              reacting={reactingId === m.id}
              onToggleReacting={() => setReactingId(reactingId === m.id ? null : m.id)}
              onReact={(emoji) => react(m.id, emoji)}
              onMoreEmoji={() => setPicker(m.id)}
              onReply={() => startReply(m)}
              onEdit={() => startEdit(m)}
              onDelete={() => remove(m)}
              onJump={jumpTo}
            />
          ),
        )}
      </ul>

      <div className="composer">
        {!atBottom && (
          <button className="jump" onClick={scrollToBottom}>
            {unread ? `${unread} new ${unread === 1 ? "message" : "messages"} ↓` : "Latest ↓"}
          </button>
        )}
        <p className="typing">{typing && `${typing} is typing...`}</p>
        {picker && (
          <EmojiPicker title={picker === "text" ? "Add emoji" : "Choose a reaction"} onPick={(emoji) => (picker === "text" ? insertEmoji(emoji) : react(picker, emoji))} onSticker={picker === "text" && !editing ? sendSticker : undefined}
            onMySticker={async (sticker) => {
              const problem = await sendMySticker(sticker);
              if (problem) onError(problem);
            }}
            onCreate={() => open("sticker")}
            onClose={() => setPicker(null)} />
        )}
        {maker === "poll" && <PollForm onSend={sendSpecial} onClose={() => setMaker(null)} />}
        {maker === "sticker" && <StickerMaker onSend={sendMySticker} onClose={() => setMaker(null)} />}
        {context && (
          <div className="context">
            <div>
              <b>{editing ? "Editing message" : `Replying to ${replyTo.name}`}</b>
              <span>{context.text || "Sticker"}</span>
            </div>
            <button onClick={reset} aria-label="Cancel">
              <Icon name="close" />
            </button>
          </div>
        )}
        <form onSubmit={send}>
          <button type="button" className="emoji-btn" onClick={() => {
              setMaker(null);
              setPicker(picker === "text" ? null : "text");
            }} aria-expanded={picker === "text"} aria-label="Emoji">
            🙂
          </button>
          {!editing && (
            <button type="button" className="icon-btn" onClick={() => open("poll")} aria-expanded={maker === "poll"} aria-label="Create a poll" title="Create a poll">
              <Icon name="poll" />
            </button>
          )}
          <textarea
            id="chat-input"
            ref={inputRef}
            rows={1}
            aria-label="Message"
            value={text}
            onChange={onChange}
            onKeyDown={onKeyDown}
            spellCheck={spellCheck}
            autoCorrect={spellCheck ? "on" : "off"}
            autoCapitalize="sentences"
            maxLength={MAX_CHARS}
            placeholder="Message"
            title="Shift + Enter for a new line. *bold*, _italic_, ~strike~, `code`"
          />
          <button type="submit" disabled={!text.trim()}>
            {editing ? "Save" : "Send"}
          </button>
        </form>
      </div>
    </aside>
  );
}
