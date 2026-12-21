// Shared interview timer. The server owns the state; each client counts down locally from it.
import { useEffect, useState } from "react";
import { socket } from "../socket";

const PRESETS = [15, 30, 45, 60, 90];
const format = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export default function Timer({ timer, canControl, startsAt, onSetTime }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!timer.running && !startsAt) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [timer.running, startsAt]);

  const left = timer.running ? Math.max(0, Math.round((timer.localEnds - now) / 1000)) : timer.remaining;
  const send = (action, minutes) => socket.emit("timer", { action, minutes });

  const untilStart = startsAt ? Math.max(0, Math.round((startsAt - now) / 1000)) : 0;
  const startLabel = startsAt && new Date(startsAt).toLocaleString([], { ...(untilStart > 43_200 && { day: "numeric", month: "short" }), hour: "2-digit", minute: "2-digit" });

  return (
    <div className={`timer ${left === 0 ? "up" : left < 300 ? "low" : ""}`} role="timer" aria-label="Interview timer">
      {startsAt && (
        <span className="starts" title="The timer starts by itself">
          Starts {startLabel}
          {untilStart < 3600 && ` (in ${format(untilStart)})`}
        </span>
      )}
      <b>{left === 0 ? "Time's up" : format(left)}</b>
      {canControl &&
        (timer.running ? (
          <button onClick={() => send("pause")} aria-label="Pause timer">
            ⏸
          </button>
        ) : (
          <button onClick={() => send("start")} disabled={left === 0} aria-label="Start timer">
            ▶
          </button>
        ))}
      {canControl && (
        <button onClick={() => send("reset")} aria-label="Reset timer">
          ↺
        </button>
      )}
      {onSetTime && <button onClick={onSetTime}>Set time</button>}
      {canControl && !onSetTime && (
        <select value={timer.duration / 60} onChange={(e) => send("set", Number(e.target.value))} aria-label="Timer duration" disabled={timer.running}>
          {[...new Set([...PRESETS, timer.duration / 60])].sort((a, b) => a - b).map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
