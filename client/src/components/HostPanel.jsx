// Host-only settings: limits, editor/viewer roles, removing people and ending the meeting.
import { useEffect, useState } from "react";
import { request } from "../socket";
import Icon from "./Icon.jsx";

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export default function HostPanel({ users, settings, limits, onClose }) {
  const [error, setError] = useState("");
  const [confirmKick, setConfirmKick] = useState(null);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handle = async (event, data) => setError((await request(event, data)).error || "");
  const kick = (userId) => {
    setConfirmKick(null);
    handle("kick", { userId });
  };

  const editors = users.filter((u) => u.role !== "viewer").length;

  return (
    <div className="overlay" onClick={onClose}>
      <section className="panel" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()}>
        <header className="panel-head">
          <h2 id="settings-title">Meeting settings</h2>
          <button onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        <div className="limits">
          <label>
            <span>Maximum viewers</span>
            <select value={settings.maxViewers} onChange={(e) => handle("settings", { maxViewers: Number(e.target.value) })}>
              {range(0, limits.viewers).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <small>{users.length - editors} viewing now</small>
          </label>
          <label>
            <span>Maximum editors (including you)</span>
            <select value={settings.maxEditors} onChange={(e) => handle("settings", { maxEditors: Number(e.target.value) })}>
              {range(1, limits.editors).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <small>{editors} editing now</small>
          </label>
        </div>

        <label className="toggle">
          <input type="checkbox" checked={settings.locked} onChange={(e) => handle("settings", { locked: e.target.checked })} />
          <span>Lock the meeting</span>
        </label>

        <label className="toggle">
          <input type="checkbox" checked={settings.allowScreenshots} onChange={(e) => handle("settings", { allowScreenshots: e.target.checked })} />
          <span>Allow screenshots</span>
        </label>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <table className="people">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <i className="av" style={{ "--c": u.color }} aria-hidden="true">
                    {u.name[0]?.toUpperCase()}
                  </i>
                  {u.name}
                  {u.inCall && <span className="badge call">In call</span>}
                </td>
                <td>
                  {u.role === "host" ? (
                    <span className="muted">Host</span>
                  ) : (
                    <div className="seg" role="group" aria-label={`Role of ${u.name}`}>
                      <button className={u.role === "editor" ? "on" : ""} aria-pressed={u.role === "editor"} onClick={() => handle("set-role", { userId: u.id, role: "editor" })}>
                        Editor
                      </button>
                      <button className={u.role === "viewer" ? "on" : ""} aria-pressed={u.role === "viewer"} onClick={() => handle("set-role", { userId: u.id, role: "viewer" })}>
                        Viewer
                      </button>
                    </div>
                  )}
                </td>
                <td>
                  {u.role !== "host" &&
                    (confirmKick === u.id ? (
                      <>
                        <button className="danger" onClick={() => kick(u.id)}>
                          Confirm remove
                        </button>{" "}
                        <button onClick={() => setConfirmKick(null)}>Cancel</button>
                      </>
                    ) : (
                      <button onClick={() => setConfirmKick(u.id)}>Remove</button>
                    ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="danger end-meeting" onClick={() => window.confirm("End the meeting for everyone?") && handle("end-meeting", null)}>
          End meeting for everyone
        </button>
      </section>
    </div>
  );
}
