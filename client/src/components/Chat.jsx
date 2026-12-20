// Room ki chat + "X likh raha hai..." indicator
import { useEffect, useRef, useState } from "react";
import { socket } from "../socket";

const time = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); // 10:45 jaisa

export default function Chat({ messages, me }) {
  const [text, setText] = useState(""); // jo likh rahe hain
  const [typing, setTyping] = useState(""); // kaun likh raha hai
  const listRef = useRef(null);
  const lastTyping = useRef(0); // typing event baar-baar na bheje

  useEffect(() => { // naya message aaye to neeche scroll
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  useEffect(() => {
    let id;
    const onTyping = (who) => { setTyping(who); clearTimeout(id); id = setTimeout(() => setTyping(""), 2000); }; // 2 sec baad hatao
    socket.on("typing", onTyping);
    return () => { socket.off("typing", onTyping); clearTimeout(id); };
  }, []);

  function onChange(e) {
    setText(e.target.value);
    if (Date.now() - lastTyping.current > 1500) { socket.emit("typing"); lastTyping.current = Date.now(); } // 1.5 sec me ek baar
  }

  function send(e) {
    e.preventDefault(); // page reload na ho
    if (!text.trim()) return;
    socket.emit("chat", text); // server ko bheja, server sabko bhejega (mujhe bhi)
    setText("");
  }

  return (
    <aside className="chat">
      <h3>Chat</h3>
      <ul ref={listRef}>
        {messages.length === 0 && <li className="muted">Abhi koi message nahi</li>}
        {messages.map((m) => m.system
          ? <li key={m.id} className="system">{m.text}</li>
          : (
            <li key={m.id} className={m.from === me?.id ? "mine" : ""}>
              <span className="who" style={{ color: m.color }}>{m.name}</span>
              <span className="when">{time(m.time)}</span>
              <p>{m.text}</p>
            </li>
          ))}
      </ul>
      <p className="typing">{typing && `${typing} likh raha hai...`}</p>
      <form onSubmit={send}>
        <input id="chat-input" value={text} onChange={onChange} maxLength={500} placeholder="Message likho..." />
        <button type="submit">Send</button>
      </form>
    </aside>
  );
}
