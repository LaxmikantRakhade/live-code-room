// People in the header: host and editors by name, viewers behind a counter.
import { useState } from "react";

const ROLE_LABEL = { host: "Host", editor: "Editor", viewer: "Viewer" };

export default function PeopleList({ users, me }) {
  const [open, setOpen] = useState(false);
  const viewers = users.filter((u) => u.role === "viewer" && u.id !== me?.id);
  const collapsed = viewers.length > 3;
  const shown = collapsed ? users.filter((u) => u.role !== "viewer" || u.id === me?.id) : users;

  return (
    <div className="people-list">
      <ul className={shown.length > 4 ? "users compact" : "users"} aria-label="People in the meeting">
        {shown.map((u) => (
          <li key={u.id} style={{ "--c": u.color }} title={`${u.name}: ${ROLE_LABEL[u.role]}`}>
            <i aria-hidden="true">{u.name[0]?.toUpperCase()}</i>
            <span className="name">
              {u.name}
              {u.id === me?.id && " (you)"}
            </span>
            {u.role !== "editor" && <span className={`badge ${u.role}`}>{ROLE_LABEL[u.role]}</span>}
          </li>
        ))}
        {collapsed && (
          <li className="more">
            <button onClick={() => setOpen(!open)} aria-expanded={open}>
              +{viewers.length} viewers
            </button>
          </li>
        )}
      </ul>
      {collapsed && open && (
        <ul className="viewer-menu" aria-label="Viewers">
          {viewers.map((u) => (
            <li key={u.id}>{u.name}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
