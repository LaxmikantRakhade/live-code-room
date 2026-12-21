// Notes for the room: written by the host, visible to everyone. The server calls them "question".
import { useState } from "react";
import { socket } from "../socket";
import Icon from "./Icon.jsx";

export default function Notes({ notes, isHost }) {
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  if (!notes && !isHost) return null;

  function save() {
    socket.emit("question", draft);
    setEditing(false);
  }

  function startEditing() {
    setDraft(notes);
    setEditing(true);
    setOpen(true);
  }

  return (
    <section className="notes">
      <div className="q-head">
        <button className="q-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name={open ? "chevronDown" : "chevronRight"} size={16} /> Notes
        </button>
        {isHost && !editing && <button onClick={startEditing}>{notes ? "Edit" : "Add notes"}</button>}
      </div>
      {open && editing && (
        <div className="q-edit">
          <textarea aria-label="Notes" value={draft} onChange={(e) => setDraft(e.target.value)} rows={5} maxLength={5000} autoFocus />
          <div className="q-actions">
            <button className="primary" onClick={save}>
              Save
            </button>
            <button onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      )}
      {open && !editing && notes && <p className="q-text">{notes}</p>}
    </section>
  );
}
