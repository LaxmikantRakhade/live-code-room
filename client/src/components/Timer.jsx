// Shared meeting timer. The server owns the state; each client counts down locally from it.
import { formatCountdown, LENGTHS, MAX_MINUTES, useSecondsUntil } from "../meeting";
import { socket } from "../socket";
import Icon from "./Icon.jsx";

const EXTEND_MINUTES = 30;

export default function Timer({ timer, closing, canControl, onSetTime }) {
  const ticking = useSecondsUntil(timer.running ? timer.localEnds : null);
  const left = timer.running ? ticking : timer.remaining;
  const send = (action, minutes) => socket.emit("timer", { action, minutes });

  return (
    <div className={`timer ${left === 0 ? "up" : left <= 300 ? "low" : ""}`} role="timer" aria-label="Meeting timer" title={closing}>
      <b>{left === 0 ? "Time's up" : formatCountdown(left)}</b>
      {canControl &&
        (timer.running ? (
          <button onClick={() => send("pause")} aria-label="Pause timer">
            <Icon name="pause" size={16} />
          </button>
        ) : (
          <button onClick={() => send("start")} disabled={left === 0} aria-label="Start timer">
            <Icon name="play" size={16} />
          </button>
        ))}
      {canControl && (
        <button onClick={() => send("reset")} aria-label="Reset timer">
          <Icon name="reset" size={16} />
        </button>
      )}
      {onSetTime && left <= 300 && timer.duration / 60 + EXTEND_MINUTES <= MAX_MINUTES && <button onClick={() => send("extend")}>+30 min</button>}
      {onSetTime && <button onClick={onSetTime}>Set time</button>}
      {canControl && !onSetTime && (
        <select value={timer.duration / 60} onChange={(e) => send("set", Number(e.target.value))} aria-label="Timer duration" disabled={timer.running}>
          {LENGTHS.map(([m]) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
