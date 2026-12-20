// Host settings: kitne log, kaun participant (code edit + baat), viewers sun sakte ya nahi, kisko hatana hai
import { useState } from "react";
import { socket } from "../socket";

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i); // [a..b]

export default function HostPanel({ users, settings, limits, onClose }) {
  const [error, setError] = useState(""); // server ne mana kiya to message
  const [confirmKick, setConfirmKick] = useState(null); // kisko hatane ka "pakka?" puch rahe

  const reply = (res) => setError(res?.error || ""); // server ka jawab
  const update = (data) => socket.emit("settings", data, reply); // setting badlo
  const setRole = (id, participant) => socket.emit("set-perm", { id, participant }, reply); // participant / viewer
  const kick = (id) => { socket.emit("kick", { id }, reply); setConfirmKick(null); }; // room se hatao

  const participants = users.filter((u) => u.participant).length; // abhi kitne participant

  return (
    <div className="overlay" onClick={onClose}>
      <section className="panel" role="dialog" aria-label="Room settings" onClick={(e) => e.stopPropagation()}>
        <header className="panel-head">
          <h2>⚙ Room settings</h2>
          <button onClick={onClose} aria-label="Band karo">✕</button>
        </header>
        <p className="muted">Aap host ho 👑. <b>Participant</b> code edit kar sakta hai aur call me bol sakta hai. <b>Viewer</b> sirf dekh sakta hai.</p>

        <div className="limits">
          <label>
            <span>Room me max log</span>
            <select value={settings.maxPeople} onChange={(e) => update({ maxPeople: Number(e.target.value) })}>
              {range(2, limits.people).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <small>Abhi {users.length} hain</small>
          </label>
          <label>
            <span>Max participants (edit + baat)</span>
            <select value={settings.maxParticipants} onChange={(e) => update({ maxParticipants: Number(e.target.value) })}>
              {range(1, limits.participants).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <small>Abhi {participants} participant</small>
          </label>
          <label className="switch">
            <span>Viewers call sun sakte?</span>
            <span className="row">
              <input type="checkbox" checked={settings.viewersCanListen} onChange={(e) => update({ viewersCanListen: e.target.checked })} />
              <b>{settings.viewersCanListen ? "Haan, sun sakte" : "Nahi"}</b>
            </span>
            <small>Viewers bol kabhi nahi sakte</small>
          </label>
        </div>

        {error && <p className="error">{error}</p>}

        <table className="people">
          <thead>
            <tr><th>Naam</th><th>Role</th><th></th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><i className="av" style={{ "--c": u.color }}>{u.name[0]?.toUpperCase()}</i>{u.name}{u.isHost && " 👑"}{u.inCall && (u.listenOnly ? " 🎧" : " 📞")}</td>
                <td>
                  {u.isHost ? <span className="muted">Host (participant)</span> : (
                    <div className="seg" role="group" aria-label={`${u.name} ka role`}>
                      <button className={u.participant ? "on" : ""} onClick={() => setRole(u.id, true)}>✏️🎙 Participant</button>
                      <button className={!u.participant ? "on" : ""} onClick={() => setRole(u.id, false)}>👀 Viewer</button>
                    </div>
                  )}
                </td>
                <td>
                  {!u.isHost && (confirmKick === u.id
                    ? <><button className="danger" onClick={() => kick(u.id)}>Pakka hatao</button> <button onClick={() => setConfirmKick(null)}>Nahi</button></>
                    : <button onClick={() => setConfirmKick(u.id)}>Hatao</button>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">Participant limit poori ho to naya aane wala viewer banta hai. Limit kam karoge to baad me aaye participant pehle viewer banenge. Hataya hua banda dobara join nahi kar sakta.</p>
      </section>
    </div>
  );
}
