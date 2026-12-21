// What people see before a planned meeting starts.
import { formatCountdown, formatDate, formatTime, useSecondsUntil } from "../meeting";
import { socket } from "../socket";

/** Guests: a large countdown. `hostAway` means the room is not open on the server yet. */
export function WaitingRoom({ plan, minutes, hostAway = false }) {
  const left = useSecondsUntil(plan.local);
  return (
    <section className="waiting" aria-labelledby="waiting-title">
      <h2 id="waiting-title">{left > 0 ? "The meeting starts in" : hostAway ? "Waiting for the host" : "Starting..."}</h2>
      {left > 0 && (
        <p className="countdown" role="timer">
          {formatCountdown(left)}
        </p>
      )}
      <p>
        {formatDate(plan.at)} to {formatTime(plan.at + minutes * 60_000)}
      </p>
    </section>
  );
}

/** Host: a bar above the editor, so everything can be prepared before the start. */
export function PlannedBar({ plan, onChange }) {
  const left = useSecondsUntil(plan.local);
  return (
    <div className="planned">
      <span>
        <b>Starts in {formatCountdown(left)}</b> · {formatDate(plan.at)}
      </span>
      <button onClick={() => socket.emit("timer", { action: "start" })}>Start now</button>
      <button onClick={onChange}>Change time</button>
    </div>
  );
}
