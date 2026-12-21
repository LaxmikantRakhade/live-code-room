// The time that is left. It starts with the meeting; near the end the host can add more.
import { formatCountdown, formatTime, MAX_MINUTES, useSecondsUntil } from "../meeting";
import { request } from "../socket";

const NEAR_END_SECONDS = 300;
const EXTEND_MINUTES = 30;

export default function Timer({ endsAt, minutes, isHost }) {
  const left = useSecondsUntil(endsAt);
  const near = left <= NEAR_END_SECONDS;
  return (
    <div className={near ? "timer low" : "timer"}>
      <b role="timer" aria-label="Time left" title={`Ends at ${formatTime(endsAt)}`}>
        {formatCountdown(left)}
      </b>
      {isHost && near && minutes + EXTEND_MINUTES <= MAX_MINUTES && <button onClick={() => request("extend", null)}>+30 min</button>}
    </div>
  );
}
