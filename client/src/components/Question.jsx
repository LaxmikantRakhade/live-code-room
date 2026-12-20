// Interview ka sawaal: host likhta hai, sabko dikhta hai
import { useState } from "react";
import { socket } from "../socket";

export default function Question({ question, isHost }) {
  const [open, setOpen] = useState(true); // box khula hai?
  const [editing, setEditing] = useState(false); // host likh raha hai?
  const [draft, setDraft] = useState(""); // likha hua (save se pehle)

  if (!question && !isHost) return null; // sawaal nahi aur host nahi to kuch mat dikhao

  function save() {
    socket.emit("question", draft); // sabko bhejo
    setEditing(false);
  }

  return (
    <section className="question">
      <div className="q-head">
        <button className="q-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "▾" : "▸"} 📝 Question</button>
        {isHost && !editing && <button onClick={() => { setDraft(question); setEditing(true); setOpen(true); }}>{question ? "Edit" : "+ Question likho"}</button>}
      </div>
      {open && (editing ? (
        <div className="q-edit">
          <textarea id="question-input" value={draft} onChange={(e) => setDraft(e.target.value)} rows={5} maxLength={5000}
            placeholder={"e.g. Two Sum\nEk array aur target diya hai. Do numbers ke index batao jinka sum target ho.\nInput: [2,7,11,15], 9  →  Output: [0,1]"} />
          <div className="q-actions">
            <button className="primary" onClick={save}>Save (sabko dikhega)</button>
            <button onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <p className={question ? "q-text" : "q-text muted"}>{question || "Abhi koi question nahi. \"+ Question likho\" dabao, sabko dikhega."}</p>
      ))}
    </section>
  );
}
