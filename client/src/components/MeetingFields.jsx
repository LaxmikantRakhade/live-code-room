// Duration and start time inputs, shared by the home page and the dialog that changes the time.
import { dayOf, formatDay, formatTime, LENGTHS, startDays, startTimes } from "../meeting";

export function LengthField({ minutes, onChange }) {
  return (
    <fieldset className="choices">
      <legend>Duration</legend>
      {LENGTHS.map(([value, label]) => (
        <label key={value}>
          <input type="radio" name="length" value={value} checked={minutes === value} onChange={() => onChange(value)} />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** `value` is the start as epoch milliseconds. */
export function StartField({ value, minutes, onChange }) {
  const day = dayOf(value);
  const times = startTimes(day);

  function changeDay(next) {
    const sameTime = value - day;
    const options = startTimes(next);
    onChange(options.find((time) => time - next >= sameTime) ?? options[0]);
  }

  return (
    <div className="start-field">
      <label>
        Date
        <select value={day} onChange={(e) => changeDay(Number(e.target.value))}>
          {startDays().map((d) => (
            <option key={d} value={d}>
              {formatDay(d)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Time
        <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
          {!times.includes(value) && <option value={value}>{formatTime(value)}</option>}
          {times.map((time) => (
            <option key={time} value={time}>
              {formatTime(time)}
            </option>
          ))}
        </select>
      </label>
      <p>Ends at {formatTime(value + minutes * 60_000)}</p>
    </div>
  );
}
