// Length and start time inputs, shared by the home page and the meeting time dialog.
import { formatDate, earliestStart, formatTime, latestStart, LENGTHS } from "../meeting";

export function LengthField({ minutes, onChange }) {
  return (
    <fieldset className="choices">
      <legend>Meeting length</legend>
      {LENGTHS.map(([value, label]) => (
        <label key={value}>
          <input type="radio" name="length" value={value} checked={minutes === value} onChange={() => onChange(value)} />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function StartField({ value, minutes, onChange }) {
  const start = new Date(value).getTime();
  return (
    <label className="start-field">
      Start time
      <input type="datetime-local" value={value} min={earliestStart()} max={latestStart()} onChange={(e) => onChange(e.target.value)} required />
      {start > 0 && (
        <small>
          {formatDate(start)} to {formatTime(start + minutes * 60_000)}. Guests who come early see a countdown.
        </small>
      )}
    </label>
  );
}
