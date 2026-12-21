// Program output (shared with the room) and the program input box.
const LANGUAGE_LABEL = { javascript: "JavaScript", python: "Python", c: "C", cpp: "C++", java: "Java" };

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
            {finished && [output.by, LANGUAGE_LABEL[output.language], `${output.ms} ms`].filter(Boolean).join(" · ")}
          </span>
          {succeeded && <span className="ok-badge">Success</span>}
          {finished && <button onClick={onClear}>Clear</button>}
        </div>
        {children}
        <pre aria-live="polite" tabIndex={0} aria-label="Program output">
          {!output && <span className="muted">{canRun ? "Press Run to see the output here." : "Output from the host and editors appears here."}</span>}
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
            <span className="muted">stdin</span>
          </label>
          <textarea id="stdin" value={stdin} onChange={(e) => setStdin(e.target.value)} placeholder={"Program input, e.g.\n4 5"} spellCheck={false} maxLength={10000} />
        </div>
      )}
    </div>
  );
}
