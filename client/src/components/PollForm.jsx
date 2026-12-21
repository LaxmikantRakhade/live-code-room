import { useState } from "react";
import Icon from "./Icon.jsx";

const MAX_OPTIONS = 8;

export default function PollForm({ onSend, onClose }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const filled = new Set(options.map((o) => o.trim()).filter(Boolean));
  const ready = question.trim() && filled.size >= 2;

  function change(index, value) {
    const next = options.map((o, i) => (i === index ? value : o));
    if (index === next.length - 1 && value && next.length < MAX_OPTIONS) next.push("");
    setOptions(next);
  }

  return (
    <form
      className="maker"
      aria-label="Create a poll"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSend({ text: question, poll: { options, multiple } });
      }}
    >
      <header>
        <b>Create a poll</b>
        <button type="button" onClick={onClose} aria-label="Close">
          <Icon name="close" size={16} />
        </button>
      </header>
      <input autoFocus aria-label="Question" placeholder="Question" maxLength={300} value={question} onChange={(e) => setQuestion(e.target.value)} />
      {options.map((option, i) => (
        <input key={i} aria-label={`Option ${i + 1}`} placeholder={`Option ${i + 1}`} maxLength={100} value={option} onChange={(e) => change(i, e.target.value)} />
      ))}
      <label className="check">
        <input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} />
        Allow several answers
      </label>
      <button type="submit" className="primary" disabled={!ready}>
        Send poll
      </button>
    </form>
  );
}
