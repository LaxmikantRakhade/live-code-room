// Home page: enter a name, then create a room or join one by id or link.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LengthField, StartField } from "../components/MeetingFields.jsx";
import { suggestedStart, toInputValue } from "../meeting";
import { hostTokenKey, request, ROOM_ID_PATTERN, storage } from "../socket";

/** Accepts a bare room id or any URL containing /room/<id>. */
function parseRoomId(input) {
  const value = input.trim();
  const fromLink = value.match(/\/room\/([a-z0-9]+)/i);
  const id = (fromLink ? fromLink[1] : value).toLowerCase();
  return ROOM_ID_PATTERN.test(id) ? id : null;
}

export default function Home() {
  const navigate = useNavigate();
  const [name, setName] = useState(() => storage.get("lcr-name"));
  const [joinInput, setJoinInput] = useState("");
  const [error, setError] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [planned, setPlanned] = useState(false);
  const [start, setStart] = useState(() => toInputValue(suggestedStart()));
  const [creating, setCreating] = useState(false);

  function requireName() {
    if (name.trim()) {
      storage.set("lcr-name", name.trim());
      return true;
    }
    setError("Please enter your name first.");
    document.getElementById("name")?.focus();
    return false;
  }

  async function createRoom(e) {
    e.preventDefault();
    if (!requireName()) return;
    setCreating(true);
    const res = await request("create-room", { minutes, startsAt: planned ? new Date(start).getTime() : undefined });
    setCreating(false);
    if (res.error) return setError(res.error);
    storage.set(hostTokenKey(res.roomId), res.hostToken); // proves to the server that this browser is the host
    navigate(`/room/${res.roomId}`);
  }

  function joinRoom(e) {
    e.preventDefault();
    if (!requireName()) return;
    const id = parseRoomId(joinInput);
    if (!id) return setError("Enter a valid room id or paste the room link.");
    const query = joinInput.match(/\?at=\d+&len=\d+/)?.[0] || ""; // the planned time in an invite link
    navigate(`/room/${id}${query}`);
  }

  return (
    <main className="home">
      <section className="hero">
        <h1>Live Code Room</h1>
        <p>Collaborative coding interviews in the browser: a shared editor, code execution in five languages, voice call, chat and a shared timer.</p>
      </section>

      <section className="card">
        <label htmlFor="name">Your name</label>
        <input
          id="name"
          value={name}
          maxLength={24}
          autoComplete="name"
          placeholder="e.g. Alex"
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
        />

        <form className="create" onSubmit={createRoom}>
          <LengthField minutes={minutes} onChange={setMinutes} />
          <fieldset className="choices">
            <legend>Start</legend>
            <label>
              <input type="radio" name="start" checked={!planned} onChange={() => setPlanned(false)} />
              <span>When I press start</span>
            </label>
            <label>
              <input type="radio" name="start" checked={planned} onChange={() => setPlanned(true)} />
              <span>At a set time</span>
            </label>
          </fieldset>
          {planned && <StartField value={start} minutes={minutes} onChange={setStart} />}
          <button className="primary" type="submit" disabled={creating}>
            {creating ? "Creating room..." : planned ? "Create a planned room" : "Create a new room"}
          </button>
        </form>

        <div className="or">
          <span>or</span>
        </div>

        <form onSubmit={joinRoom} className="join">
          <input
            id="join"
            aria-label="Room id or link"
            value={joinInput}
            placeholder="Room id or link"
            onChange={(e) => {
              setJoinInput(e.target.value);
              setError("");
            }}
          />
          <button type="submit">Join</button>
        </form>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      <ul className="features">
        <li>
          <b>Live editor</b>Real-time collaborative editing with named cursors
        </li>
        <li>
          <b>Run code</b>C, C++, Java, Python and JavaScript, with program input
        </li>
        <li>
          <b>Voice call and chat</b>Talk to the host and editors while you code
        </li>
        <li>
          <b>Host controls</b>Editor and viewer roles, room limits and a shared timer
        </li>
      </ul>
    </main>
  );
}
