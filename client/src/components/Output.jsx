// Program output (shared with the room) and the program input box.
export default function Output({ output, onClear, stdin, setStdin, canRun, children }) {
  const finished = output && !output.pending;
  const succeeded = finished && output.exitCode === 0 && !output.lines.some((l) => l.type === "error");

  return (
    <div className="output">
      <div className="output-pane">
        <div className="output-head">
          <b>Output</b>
          <span className="muted">
            {output?.pending && `${output.by || "Someone"} is running the code...`}
            {finished && [output.file, output.by, `${output.ms} ms`].filter(Boolean).join(" · ")}
          </span>
          {succeeded && <span className="ok-badge">Success</span>}
          {finished && <button onClick={onClear}>Clear</button>}
        </div>
        {children}
        <pre role="log" tabIndex={0} aria-label="Program output">
          {output?.pending && <span className="muted">Compiling and running...</span>}
          {finished && output.lines.length === 0 && <span className="muted">(no output)</span>}
          {output?.lines.map((line, i) => (
            <div key={i} className={line.type}>
              {line.text}
            </div>
          ))}
        </pre>
      </div>
      {canRun && (
        <div className="input-pane">
          <label htmlFor="stdin" className="output-head">
            <b>Input</b>
          </label>
          <textarea id="stdin" value={stdin} onChange={(e) => setStdin(e.target.value)} spellCheck={false} maxLength={10000} />
        </div>
      )}
    </div>
  );
}
