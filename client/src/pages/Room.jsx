// Room page: editor + output + chat + timer, sab ek jagah
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useParams, useNavigate } from "react-router-dom";
import Editor from "@monaco-editor/react"; // VS Code wala editor
import { MonacoBinding } from "y-monaco"; // Yjs text <-> Monaco editor jodta hai (cursor bhi)
import { createCollab } from "../collab"; // shared code (Yjs) socket ke upar
import { socket, clientKey, tabId } from "../socket"; // clientKey = browser ki pehchaan (host yaad rakhne ke liye)
import { LANGUAGES, TEMPLATES, isTemplate } from "../templates"; // languages + shuruaati code
import Timer from "../components/Timer.jsx";
import Chat from "../components/Chat.jsx";
import Output from "../components/Output.jsx";
import VoiceCall from "../components/VoiceCall.jsx";
import HostPanel from "../components/HostPanel.jsx";
import Question from "../components/Question.jsx";

function subscribeConn(cb) { // connect/disconnect pe React ko batao
  socket.on("connect", cb);
  socket.on("disconnect", cb);
  return () => { socket.off("connect", cb); socket.off("disconnect", cb); };
}

function readName() { try { return localStorage.getItem("lcr-name") || ""; } catch { return ""; } }

export default function Room() {
  const { roomId } = useParams(); // URL se room id
  const navigate = useNavigate();
  const [name, setName] = useState(readName); // user ka naam
  const [nameInput, setNameInput] = useState("");
  const [joined, setJoined] = useState(false); // room me aa gaye?
  const [error, setError] = useState("");
  const connected = useSyncExternalStore(subscribeConn, () => socket.connected); // socket connected hai ya nahi (hamesha sahi value)
  const [me, setMe] = useState(null); // mera user object
  const [users, setUsers] = useState([]); // room ke sab log
  const [language, setLanguage] = useState("javascript");
  const [messages, setMessages] = useState([]); // chat
  const [timer, setTimer] = useState(null); // timer ka data
  const [output, setOutput] = useState(null); // run ka result
  const [running, setRunning] = useState(false); // code chal raha hai?
  const [stdin, setStdin] = useState(""); // program ka input (scanf / input() ke liye)
  const [copied, setCopied] = useState(false); // link copy hua?
  const [settings, setSettings] = useState(null); // host ki limits
  const [limits, setLimits] = useState(null); // sabse badi limits (10 / 5 / 5)
  const [showSettings, setShowSettings] = useState(false); // settings panel khula?
  const [question, setQuestion] = useState(""); // interview ka sawaal
  const [collab, setCollab] = useState(null); // shared code (Yjs)
  const [editor, setEditor] = useState(null); // monaco editor (ban gaya to)
  const [offlineLong, setOfflineLong] = useState(false); // 2 sec se zyada disconnected?

  const collabRef = useRef(null); // latest collab (cleanup ke liye)
  const lastCodeRef = useRef(""); // aakhri code: server restart ho to wapas bhej sakein

  // ---------- room join + sab events ----------
  useEffect(() => {
    if (!name) return; // naam nahi to pehle naam pucho

    function join() {
      const hostToken = (() => { try { return localStorage.getItem(`lcr-host-${roomId}`) || ""; } catch { return ""; } })(); // room banaya tha to token
      socket.emit("join-room", { roomId, name, key: clientKey, tab: tabId, hostToken, lastCode: lastCodeRef.current || undefined }, (res) => {
        if (res.error) return setError(res.error);
        setError("");
        setMe(res.me); setUsers(res.users); setMessages(res.messages); setSettings(res.settings); setLimits(res.limits);
        setLanguage(res.language); onTimer(res.timer); setQuestion(res.question || "");
        collabRef.current?.destroy(); // purana (reconnect se pehle wala) hatao
        collabRef.current = createCollab(socket, res.yState); // server ka code le ke naya shared doc
        setCollab(collabRef.current);
        setJoined(true);
      });
    }

    const onConnect = () => join(); // connect / reconnect pe dobara join
    const onLang = (lang) => setLanguage(lang);
    const onChat = (msg) => setMessages((m) => [...m.slice(-99), msg]); // naya message
    const onOutput = (out) => setOutput(out); // dusre ne run kiya
    const onRunStart = ({ by }) => setOutput({ pending: true, by, lines: [] }); // dusre ne Run dabaya
    const onKicked = () => setError("Host ne aapko is room se hata diya"); // host ne nikala
    const onTimer = (t) => setTimer({ ...t, localEnds: Date.now() + t.remaining * 1000 }); // apni ghadi ke hisaab se kab khatam hoga

    socket.on("connect", onConnect);
    socket.on("users", setUsers);
    socket.on("question", setQuestion);
    socket.on("language-change", onLang);
    socket.on("chat", onChat);
    socket.on("timer", onTimer);
    socket.on("run-output", onOutput);
    socket.on("run-start", onRunStart);
    socket.on("settings", setSettings);
    socket.on("kicked", onKicked);
    if (socket.connected) join(); // pehle se connected ho to turant join

    return () => { // page chhoda: sab listener hatao aur room se niklo
      socket.off("connect", onConnect);
      socket.off("users", setUsers);
      socket.off("question", setQuestion);
      socket.off("language-change", onLang);
      socket.off("chat", onChat);
      socket.off("timer", onTimer);
      socket.off("run-output", onOutput);
      socket.off("run-start", onRunStart);
      socket.off("settings", setSettings);
      socket.off("kicked", onKicked);
      socket.emit("leave-room");
      collabRef.current?.destroy();
      collabRef.current = null;
    };
  }, [roomId, name]);

  // ---------- editor <-> shared code jodo (Yjs binding) ----------
  useEffect(() => {
    if (!collab || !editor) return;
    const binding = new MonacoBinding(collab.ytext, editor.getModel(), new Set([editor]), collab.awareness); // ab editor = shared text
    const remember = () => { lastCodeRef.current = collab.ytext.toString(); }; // aakhri code yaad rakho
    remember();
    collab.ytext.observe(remember);
    return () => { collab.ytext.unobserve(remember); binding.destroy(); };
  }, [collab, editor]);

  // mera naam + rang cursor ke saath dikhe; naya banda aaye to dobara batao, gaye hue ke cursor hatao
  const myself = users.find((u) => u.id === me?.id) || me; // meri latest permission (host badle to turant)
  useEffect(() => {
    if (!collab || !myself) return;
    collab.awareness.setLocalStateField("user", { id: myself.id, name: myself.name, color: myself.color });
    collab.removeGone(new Set(users.map((u) => u.id)));
  }, [collab, users, myself?.id, myself?.name, myself?.color]); // eslint-disable-line react-hooks/exhaustive-deps

  // dusre logo ke cursor ka rang + naam (CSS banake page me daalo)
  useEffect(() => {
    if (!collab) return;
    const style = document.createElement("style");
    document.head.appendChild(style);
    const draw = () => {
      const safe = (t) => String(t).replace(/["\\\n]/g, ""); // CSS me galat character na jaye
      style.textContent = [...collab.awareness.getStates()].filter(([cid, st]) => cid !== collab.doc.clientID && st.user).map(([cid, st]) => `
        .yRemoteSelection-${cid} { background: ${safe(st.user.color)}40; }
        .yRemoteSelectionHead-${cid} { position: absolute; border-left: 2px solid ${safe(st.user.color)}; height: 100%; box-sizing: border-box; }
        .yRemoteSelectionHead-${cid}::after { content: "${safe(st.user.name)}"; position: absolute; top: -1.3em; left: -2px; background: ${safe(st.user.color)}; color: #0f1117; font: 600 11px/1.3 system-ui, sans-serif; padding: 0 4px; border-radius: 3px 3px 3px 0; white-space: nowrap; pointer-events: none; }`).join("");
    };
    draw();
    collab.awareness.on("change", draw);
    return () => { collab.awareness.off("change", draw); style.remove(); };
  }, [collab]);

  // 2 sec se zyada connection nahi to bada banner dikhao
  useEffect(() => {
    if (connected) { const t = setTimeout(() => setOfflineLong(false), 0); return () => clearTimeout(t); }
    const t = setTimeout(() => setOfflineLong(true), 2000);
    return () => clearTimeout(t);
  }, [connected]);

  const code = () => collabRef.current?.ytext.toString() ?? ""; // abhi ka code

  function onEditorMount(ed, monaco) { // editor ban gaya
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current()); // Ctrl/Cmd + Enter = Run
    setEditor(ed);
  }

  function changeLanguage(lang) {
    if (!canEdit) return;
    setLanguage(lang);
    socket.emit("language-change", lang); // sabka editor badle
    const label = LANGUAGES.find((l) => l.id === lang)?.label || lang;
    // apna code nahi likha tha to seedha template; likha tha to poocho (warna purana code nayi language me error dega)
    if (isTemplate(code()) || window.confirm(`Code ko ${label} ke starter code se badal dein?\n\nOK = naya ${label} template (sabke liye)\nCancel = apna code rakho`))
      collabRef.current?.replaceAll(TEMPLATES[lang]);
  }

  function run() {
    if (running || !joined) return;
    setRunning(true);
    setOutput({ pending: true, by: me?.name, lines: [] });
    const guard = setTimeout(() => setRunning(false), 30000); // server ne jawab nahi diya to button wapas chalu
    socket.emit("run", { language, code: code(), stdin }, (res) => { // server pe compile + run
      clearTimeout(guard);
      setOutput(res); // server ka result (baaki logo ko server khud bhejta hai)
      setRunning(false);
    });
  }
  const runRef = useRef(run); // editor shortcut ke liye latest run function
  useEffect(() => { runRef.current = run; }); // har render ke baad latest run rakho

  const canEdit = !!myself?.canEdit; // code edit kar sakta hoon?
  const isHost = !!myself?.isHost; // main host hoon?
  const isParticipant = !!myself?.participant; // participant hoon?

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href); // room ka link copy
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { window.prompt("Ye link copy karo:", window.location.href); }
  }

  function saveName(e) { // link se aaye user ka naam
    e.preventDefault();
    const n = nameInput.trim();
    if (!n) return;
    try { localStorage.setItem("lcr-name", n); } catch { /* chhodo */ }
    setName(n);
  }

  // ---------- naam nahi hai: pehle naam pucho ----------
  if (!name) {
    return (
      <main className="home">
        <form className="card" onSubmit={saveName}>
          <h2>Room <code>{roomId}</code> join karo</h2>
          <label htmlFor="name">Aapka naam</label>
          <input id="name" autoFocus maxLength={24} value={nameInput} onChange={(e) => setNameInput(e.target.value)} placeholder="e.g. Rahul" />
          <button className="primary" type="submit">Join room</button>
        </form>
      </main>
    );
  }

  if (error) {
    return (
      <main className="home">
        <div className="card">
          <h2>Room join nahi hua</h2>
          <p className="error">{error}</p>
          <button className="primary" onClick={() => navigate("/")}>Home pe jao</button>
        </div>
      </main>
    );
  }

  return (
    <div className="room">
      {offlineLong && (
        <div className="offline" role="alert">
          ⚠️ Server se connection nahi hai. Dobara jodne ki koshish ho rahi hai... (local par chala rahe ho to terminal me <code>npm run dev</code> chal raha hai?)
        </div>
      )}
      <header className="topbar">
        <a className="brand" href="/">⌨ Live Code Room</a>
        <div className="roominfo">
          <span>Room <code>{roomId}</code></span>
          <button onClick={copyLink}>{copied ? "Copied ✓" : "Copy link"}</button>
        </div>
        <ul className="users">
          {users.map((u) => (
            <li key={u.id} style={{ "--c": u.color }} title={`${u.name}${u.isHost ? " (host)" : ""}${u.participant ? " · participant (edit + baat)" : " · viewer (sirf dekh sakta)"}`}>
              <i>{u.name[0]?.toUpperCase()}</i>{u.name}{u.id === me?.id && " (aap)"}{u.isHost && " 👑"}{!u.participant && " 👀"}
            </li>
          ))}
        </ul>
        {joined && <VoiceCall users={users} me={myself} viewersCanListen={settings?.viewersCanListen ?? true} />}
        {timer && <Timer timer={timer} canControl={isParticipant} />}
        <span className={`dot ${connected ? "on" : ""}`} title={connected ? "Connected" : "Reconnecting..."} />
        {isHost && <button className="settings-btn" onClick={() => setShowSettings(true)}>👑 Host settings</button>}
        <button className="leave" onClick={() => navigate("/")}>Leave</button>
      </header>
      {showSettings && isHost && settings && limits && <HostPanel users={users} settings={settings} limits={limits} onClose={() => setShowSettings(false)} />}

      <section className="workspace">
        <div className="editor-col">
          <Question question={question} isHost={isHost} />
          <div className="toolbar">
            <select value={language} onChange={(e) => changeLanguage(e.target.value)} aria-label="Language" disabled={!canEdit}>
              {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
            {canEdit
              ? <span className="hint">Ctrl/Cmd + Enter = Run</span>
              : <span className="hint viewonly">👀 Aap viewer ho: code dekh sakte ho. Edit aur baat ke liye host aapko participant banayega.</span>}
            <button className="run" onClick={run} disabled={running || !joined || !connected}>
              {running ? "Running..." : "▶ Run"}
            </button>
          </div>
          <div className="editor">
            <Editor
              theme="vs-dark"
              language={language}
              onMount={onEditorMount}
              loading={<p className="muted">Editor load ho raha hai...</p>}
              options={{ fontSize: 14, minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true, tabSize: 2, readOnly: !canEdit }} // readOnly = sirf dekh sakta
            />
          </div>
          <Output output={output} onClear={() => setOutput(null)} stdin={stdin} setStdin={setStdin} />
        </div>
        <Chat messages={messages} me={me} />
      </section>
    </div>
  );
}
