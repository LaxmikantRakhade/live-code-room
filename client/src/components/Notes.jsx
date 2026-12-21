// Notes for the room: written by the host, visible to everyone. The server calls them "question".
import { useState } from "react";
import { socket } from "../socket";
import Icon from "./Icon.jsx";

export default function Notes({ notes, isHost, editing, onEditing }) {
  const [open, setOpen] = useState(true);
  const [draft, setDraft] = useState(notes);

  if (!notes && !editing) return null;

  function save() {
    socket.emit("question", draft);
    onEditing(false);
  }

  function cancel() {
    setDraft(notes);
    onEditing(false);
  }

  function startEditing() {
    setDraft(notes);
    onEditing(true);
    setOpen(true);
  }

  return (
    <section className="notes">
      <div className="q-head">
        <button className="q-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name={open ? "chevronDown" : "chevronRight"} size={16} /> Notes
        </button>
        {isHost && !editing && <button onClick={startEditing}>Edit</button>}
      </div>
      {open && editing && (
        <div className="q-edit">
          <textarea aria-label="Notes" value={draft} onChange={(e) => setDraft(e.target.value)} rows={5} maxLength={5000} autoFocus />
          <div className="q-actions">
            <button className="primary" onClick={save}>
              Save
            </button>
            <button onClick={cancel}>Cancel</button>
          </div>
        </div>
      )}
      {open && !editing && notes && <p className="q-text">{notes}</p>}
    </section>
  );
}
