// Interview question: written by the host, visible to everyone.
import { useState } from "react";
import { socket } from "../socket";
import Icon from "./Icon.jsx";

export default function Question({ question, isHost }) {
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  if (!question && !isHost) return null;

  function save() {
    socket.emit("question", draft);
    setEditing(false);
  }

  function startEditing() {
    setDraft(question);
    setEditing(true);
    setOpen(true);
  }

  return (
    <section className="question">
      <div className="q-head">
        <button className="q-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name={open ? "chevronDown" : "chevronRight"} size={16} /> Question
        </button>
        {isHost && !editing && <button onClick={startEditing}>{question ? "Edit" : "Add question"}</button>}
      </div>
      {open &&
        (editing ? (
          <div className="q-edit">
            <textarea
              id="question-input"
              aria-label="Interview question"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={5}
              maxLength={5000}
              placeholder={"e.g. Two Sum\nGiven an array of integers and a target, return the indices of the two numbers that add up to the target.\nInput: [2,7,11,15], 9  →  Output: [0,1]"}
            />
            <div className="q-actions">
              <button className="primary" onClick={save}>
                Save and share
              </button>
              <button onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <p className={question ? "q-text" : "q-text muted"}>{question || 'No question yet. Use "Add question" to share one with the room.'}</p>
        ))}
    </section>
  );
}
