// Errors from the last run, with a way to jump to the line and to apply a suggested fix.
export default function Problems({ problems, canEdit, onGoTo, onFix }) {
  if (!problems.length) return null;
  return (
    <ul className="problems" aria-label="Problems found by the last run">
      {problems.slice(0, 5).map((p) => (
        <li key={`${p.line}-${p.message}`}>
          <span>
            <b>Line {p.line}</b> {p.message}
          </span>
          {canEdit && p.fix && (
            <button className="fix" onClick={() => onFix(p)}>
              Change to {p.fix}
            </button>
          )}
          <button onClick={() => onGoTo(p)}>Go to line</button>
        </li>
      ))}
    </ul>
  );
}
