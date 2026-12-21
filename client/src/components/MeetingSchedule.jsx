// Host dialog: changes the time of a meeting that has not started yet.
import { useEffect, useState } from "react";
import { request } from "../socket";
import { LengthField, StartField } from "./MeetingFields.jsx";
import Icon from "./Icon.jsx";

export default function MeetingSchedule({ plan, minutes: current, onClose }) {
  const [start, setStart] = useState(plan.at);
  const [minutes, setMinutes] = useState(current);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save(e) {
    e.preventDefault();
    const res = await request("schedule", { startsAt: start, minutes });
    if (res.error) setError(res.error);
    else onClose();
  }

  return (
    <div className="overlay" onClick={onClose}>
      <section className="panel schedule" role="dialog" aria-modal="true" aria-labelledby="schedule-title" onClick={(e) => e.stopPropagation()}>
        <header className="panel-head">
          <h2 id="schedule-title">Change time</h2>
          <button onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        <form onSubmit={save}>
          <StartField value={start} minutes={minutes} onChange={setStart} />
          <LengthField minutes={minutes} onChange={setMinutes} />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="primary">
            Save
          </button>
        </form>
      </section>
    </div>
  );
}
