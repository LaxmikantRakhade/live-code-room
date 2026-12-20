// Interview timer: sabke screen pe ek hi time, server se control hota hai
import { useEffect, useState } from "react";
import { socket } from "../socket";

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; // 125 -> "02:05"

export default function Timer({ timer, canControl }) {
  const [now, setNow] = useState(() => Date.now()); // har second update hoga

  useEffect(() => {
    if (!timer.running) return;
    const id = setInterval(() => setNow(Date.now()), 500); // aadha second me refresh
    return () => clearInterval(id); // band karo jab zarurat nahi
  }, [timer.running]);

  const left = timer.running ? Math.max(0, Math.round((timer.localEnds - now) / 1000)) : timer.remaining; // kitna bacha
  const send = (action, minutes) => socket.emit("timer", { action, minutes }); // server ko bolo

  return (
    <div className={`timer ${left === 0 ? "up" : left < 300 ? "low" : ""}`}>
      <b>{left === 0 ? "Time up!" : fmt(left)}</b>
      {canControl && (timer.running
        ? <button onClick={() => send("pause")} aria-label="Pause">⏸</button>
        : <button onClick={() => send("start")} disabled={left === 0} aria-label="Start">▶</button>)}
      {canControl && <button onClick={() => send("reset")} aria-label="Reset">↺</button>}
      {canControl && (
        <select value={timer.duration / 60} onChange={(e) => send("set", Number(e.target.value))} aria-label="Minutes" disabled={timer.running}>
          {[15, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
        </select>
      )}
    </div>
  );
}
