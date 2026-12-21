import { socket } from "../socket";

export default function Poll({ message, me }) {
  const { options, multiple, closed } = message.poll;
  const people = new Set(options.flatMap((o) => Object.keys(o.votes)));
  const canClose = !closed && (message.from === me?.uid || me?.role === "host");

  return (
    <div className="poll">
      <b className="poll-question">{message.text}</b>
      {options.map((option, i) => {
        const names = Object.values(option.votes);
        const percent = people.size ? Math.round((names.length / people.size) * 100) : 0;
        const mine = !!me && me.uid in option.votes;
        return (
          <button
            key={i}
            className={mine ? "option on" : "option"}
            aria-pressed={mine}
            disabled={closed}
            title={names.join(", ")}
            aria-label={`${option.text}: ${names.length} ${names.length === 1 ? "vote" : "votes"}`}
            onClick={() => socket.emit("poll-vote", { id: message.id, option: i })}
          >
            <i style={{ width: `${percent}%` }} />
            <span>{option.text}</span>
            <span className="votes">{names.length}</span>
          </button>
        );
      })}
      <div className="poll-foot">
        <span>
          {people.size} {people.size === 1 ? "person" : "people"} voted
          {closed ? " · Closed" : multiple ? " · Several answers" : ""}
        </span>
        {canClose && <button onClick={() => socket.emit("poll-close", { id: message.id })}>Close poll</button>}
      </div>
    </div>
  );
}
