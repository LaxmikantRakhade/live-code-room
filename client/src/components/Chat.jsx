// Room chat with a typing indicator.
import { useEffect, useRef, useState } from "react";
import { socket } from "../socket";

const formatTime = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function Chat({ messages, me }) {
  const [text, setText] = useState("");
  const [typing, setTyping] = useState("");
  const listRef = useRef(null);
  const lastTypingSent = useRef(0);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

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

  function onChange(e) {
    setText(e.target.value);
    if (Date.now() - lastTypingSent.current > 1500) {
      socket.emit("typing");
      lastTypingSent.current = Date.now();
    }
  }

  function send(e) {
    e.preventDefault();
    if (!text.trim()) return;
    socket.emit("chat", text);
    setText("");
  }

  return (
    <aside className="chat" aria-label="Chat">
      <h3>Chat</h3>
      <ul ref={listRef} aria-live="polite">
        {messages.length === 0 && <li className="muted">No messages yet</li>}
        {messages.map((m) =>
          m.system ? (
            <li key={m.id} className="system">
              {m.text}
            </li>
          ) : (
            <li key={m.id} className={m.from === me?.id ? "mine" : ""}>
              <span className="who" style={{ color: m.color }}>
                {m.name}
              </span>
              <span className="when">{formatTime(m.time)}</span>
              <p>{m.text}</p>
            </li>
          ),
        )}
      </ul>
      <p className="typing">{typing && `${typing} is typing...`}</p>
      <form onSubmit={send}>
        <input id="chat-input" aria-label="Message" value={text} onChange={onChange} maxLength={500} placeholder="Write a message..." autoComplete="off" />
        <button type="submit" disabled={!text.trim()}>
          Send
        </button>
      </form>
    </aside>
  );
}
