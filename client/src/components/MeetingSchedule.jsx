// Host dialog: the length of the meeting, and whether it starts now or by itself at a chosen time.
import { useEffect, useState } from "react";
import { formatTime, suggestedStart, toInputValue } from "../meeting";
import { request, socket } from "../socket";
import { LengthField, StartField } from "./MeetingFields.jsx";
import Icon from "./Icon.jsx";

export default function MeetingSchedule({ plan, timer, closesAt, onClose }) {
  const [start, setStart] = useState(() => toInputValue(plan?.at || suggestedStart()));
  const [minutes, setMinutes] = useState(timer.duration / 60);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save(data) {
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
            <Icon name="close" />
          </button>
        </header>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save({ startsAt: new Date(start).getTime(), minutes });
          }}
        >
          <LengthField minutes={minutes} onChange={setMinutes} />
          <StartField value={start} minutes={minutes} onChange={setStart} />
          {closesAt && <p className="muted">Room closes at {formatTime(closesAt)}</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="row-actions">
            <button type="submit" className="primary">
              {plan ? "Update start time" : "Set start time"}
            </button>
            <button type="button" onClick={startNow}>
              Start now
            </button>
            {plan && (
              <button type="button" onClick={() => save({ startsAt: null })}>
                Cancel meeting time
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
