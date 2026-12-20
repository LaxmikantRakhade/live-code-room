// Run ka output + Input (stdin) box
const LABEL = { javascript: "JavaScript", python: "Python", c: "C", cpp: "C++", java: "Java" };

export default function Output({ output, onClear, stdin, setStdin }) {
  const ok = output && !output.pending && !output.lines.some((l) => l.type === "error"); // koi error nahi
  return (
    <div className="output">
      <div className="output-pane">
        <div className="output-head">
          <b>Output</b>
          <span className="muted">
            {output?.pending && `${output.by || "Koi"} ne Run dabaya, chal raha hai...`}
            {output && !output.pending && `${output.by ? `${output.by} · ` : ""}${LABEL[output.language] || ""} · ${output.ms} ms`}
          </span>
          {ok && <span className="ok-badge">✓ Success</span>}
          {output && !output.pending && <button onClick={onClear}>Clear</button>}
        </div>
        <pre>
          {!output && <span className="muted">Run dabao, output yahan aayega</span>}
          {output?.pending && <span className="muted">⏳ Compile + run ho raha hai...</span>}
          {output && !output.pending && output.lines.length === 0 && <span className="muted">(koi output nahi)</span>}
          {output?.lines.map((l, i) => <div key={i} className={l.type}>{l.text}</div>)} {/* error laal, warn peela */}
        </pre>
      </div>
      <div className="input-pane">
        <label htmlFor="stdin" className="output-head"><b>Input</b><span className="muted">scanf / input() / Scanner</span></label>
        <textarea id="stdin" value={stdin} onChange={(e) => setStdin(e.target.value)} placeholder={"Program ka input yahan\ne.g.\n4 5"} spellCheck={false} />
      </div>
    </div>
  );
}
