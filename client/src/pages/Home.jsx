// Home page: naam daalo, naya room banao ya kisi room me join karo
import { useState } from "react";
import { useNavigate } from "react-router-dom"; // code se dusre page pe jaane ke liye

const newRoomId = () => crypto.randomUUID().slice(0, 8); // random 8 letter ka room id

function readName() { try { return localStorage.getItem("lcr-name") || ""; } catch { return ""; } } // pichla naam yaad

export default function Home() {
  const navigate = useNavigate();
  const [name, setName] = useState(readName); // user ka naam
  const [joinId, setJoinId] = useState(""); // join karne ke liye room id ya link
  const [error, setError] = useState("");

  function saveName() { // naam browser me save, agli baar dobara na likhna pade
    try { localStorage.setItem("lcr-name", name.trim()); } catch { /* storage band ho to chhodo */ }
  }

  function createRoom() {
    if (!name.trim()) return setError("Pehle apna naam likho");
    saveName();
    const id = newRoomId();
    try { localStorage.setItem(`lcr-host-${id}`, crypto.randomUUID()); } catch { /* chhodo */ } // host token: isi browser ko host banayega
    navigate(`/room/${id}`); // naye room pe chale gaye
  }

  function joinRoom(e) {
    e.preventDefault(); // form submit pe page reload na ho
    if (!name.trim()) return setError("Pehle apna naam likho");
    const id = joinId.trim().split("/room/").pop().split(/[?#]/)[0]; // poora link daala ho to bhi id nikal lo
    if (!id) return setError("Room id ya link daalo");
    saveName();
    navigate(`/room/${id}`);
  }

  return (
    <main className="home">
      <section className="hero">
        <h1>Live Code Interview Room</h1>
        <p>Ek link bhejo, saath me code likho, call pe baat karo aur browser me run karo. Chat aur interview timer bhi saath me.</p>
      </section>

      <section className="card">
        <label htmlFor="name">Aapka naam</label>
        <input id="name" value={name} maxLength={24} placeholder="e.g. Laxmikant"
          onChange={(e) => { setName(e.target.value); setError(""); }} />

        <button className="primary" onClick={createRoom}>+ Naya room banao</button>

        <div className="or"><span>ya</span></div>

        <form onSubmit={joinRoom} className="join">
          <input id="join" value={joinId} placeholder="Room id ya link paste karo"
            onChange={(e) => { setJoinId(e.target.value); setError(""); }} />
          <button type="submit">Join</button>
        </form>

        {error && <p className="error">{error}</p>}
      </section>

      <ul className="features">
        <li><b>Live editor</b> jo bhi likho, dusre ko turant dikhe</li>
        <li><b>Run</b> JavaScript browser me hi chalao</li>
        <li><b>Voice call + chat</b> code karte waqt bolo ya likho</li>
        <li><b>Timer</b> sabke liye ek hi interview timer</li>
      </ul>
    </main>
  );
}
