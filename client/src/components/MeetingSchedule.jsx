// Host settings: plan when the meeting starts. The server starts the timer at that moment.
import { useState } from "react";

const PRESETS = [15, 30, 45, 60, 90];

/** Value for a datetime-local input, in the local time zone. */
function toInputValue(ms) {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function MeetingSchedule({ startsAt, timer, onSave }) {
  const [value, setValue] = useState(() => toInputValue(startsAt || Date.now() + 10 * 60_000));
  const [minutes, setMinutes] = useState(timer.duration / 60);

  function save(e) {
    e.preventDefault();
    onSave({ startsAt: new Date(value).getTime(), minutes });
  }

  return (
    <form className="schedule" onSubmit={save}>
      <b>Meeting start</b>
      <div className="schedule-row">
        <input type="datetime-local" aria-label="Start time" value={value} onChange={(e) => setValue(e.target.value)} required />
        <select aria-label="Meeting length" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {PRESETS.map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </select>
        <button type="submit">{startsAt ? "Update" : "Set start time"}</button>
        {startsAt && (
          <button type="button" onClick={() => onSave({ startsAt: null })}>
            Cancel meeting time
          </button>
        )}
      </div>
      <small>{startsAt ? `The timer starts by itself on ${new Date(startsAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.` : "The timer starts by itself at this time."}</small>
    </form>
  );
}
