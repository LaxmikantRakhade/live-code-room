// Host dialog: how long the meeting is, and whether it starts now or by itself at a chosen time.
import { useEffect, useState } from "react";
import { request, socket } from "../socket";

const PRESETS = [15, 30, 45, 60, 90, 120];
const MIN = 1;
const MAX = 300;

/** Value for a datetime-local input, in the local time zone. */
function toInputValue(ms) {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const clock = (ms) => new Date(ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export default function MeetingSchedule({ startsAt, timer, onClose }) {
  const [value, setValue] = useState(() => toInputValue(startsAt || Date.now() + 10 * 60_000));
  const [length, setLength] = useState(String(timer.duration / 60));
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const minutes = Number(length);
  const validLength = Number.isInteger(minutes) && minutes >= MIN && minutes <= MAX;
  const start = new Date(value).getTime();

  async function plan(data) {
    const res = await request("schedule", data);
    if (res.error) setError(res.error);
    else onClose();
  }

  function startNow() {
    socket.emit("timer", { action: "set", minutes });
    socket.emit("timer", { action: "start" });
    onClose();
  }

  return (
    <div className="overlay" onClick={onClose}>
      <section className="panel schedule" role="dialog" aria-modal="true" aria-labelledby="schedule-title" onClick={(e) => e.stopPropagation()}>
        <header className="panel-head">
          <h2 id="schedule-title">Meeting time</h2>
          <button onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            plan({ startsAt: start, minutes });
          }}
        >
          <label>
            <b>Length in minutes</b>
            <input type="number" min={MIN} max={MAX} step="1" value={length} onChange={(e) => setLength(e.target.value)} onFocus={(e) => e.target.select()} required autoFocus />
          </label>
          <div className="schedule-row" role="group" aria-label="Common lengths">
            {PRESETS.map((m) => (
              <button type="button" key={m} aria-pressed={minutes === m} className={minutes === m ? "on" : ""} onClick={() => setLength(String(m))}>
                {m} min
              </button>
            ))}
          </div>
          <label>
            <b>Start time</b>
            <input type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} required />
          </label>
          <p className="muted">
            {validLength && start ? `The timer starts by itself on ${clock(start)} and ends at ${new Date(start + minutes * 60_000).toLocaleTimeString([], { timeStyle: "short" })}.` : `Choose a start time and a length from ${MIN} to ${MAX} minutes.`}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="schedule-row">
            <button type="submit" className="primary">
              {startsAt ? "Update start time" : "Set start time"}
            </button>
            <button type="button" onClick={startNow} disabled={!validLength}>
              Start now
            </button>
            {startsAt && (
              <button type="button" onClick={() => plan({ startsAt: null })}>
                Cancel meeting time
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
