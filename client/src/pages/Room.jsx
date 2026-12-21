// Room page: question, editor, output, chat, voice call and timer.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import "../monaco";
import Editor from "@monaco-editor/react";
import { MonacoBinding } from "y-monaco";
import { createCollab } from "../collab";
import { applyFix, attachEditorHelp, clearProblems, goToProblem, listProblems, onProblemsChange, showProblems } from "../editorHelp";
import { inviteLink, planFromLink, readDraft, removeOldDrafts, saveDraft } from "../meeting";
import { editorOptions, editorTheme, indentSize, useSettings } from "../settings";
import { clientKey, hostTokenKey, request, ROOM_ID_PATTERN, socket, storage, tabId } from "../socket";
import { LANGUAGES, TEMPLATES, isTemplate } from "../templates";
import Chat from "../components/Chat.jsx";
import Icon from "../components/Icon.jsx";
import HostPanel from "../components/HostPanel.jsx";
import MeetingSchedule from "../components/MeetingSchedule.jsx";
import Output from "../components/Output.jsx";
import PeopleList from "../components/PeopleList.jsx";
import Problems from "../components/Problems.jsx";
import Question from "../components/Question.jsx";
import ScreenGuard from "../components/ScreenGuard.jsx";
import SettingsPanel from "../components/SettingsPanel.jsx";
import ThemeButton from "../components/ThemeButton.jsx";
import Timer from "../components/Timer.jsx";
import { PlannedBar, WaitingRoom } from "../components/Waiting.jsx";
import VoiceCall from "../components/VoiceCall.jsx";

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function subscribeToConnection(callback) {
  socket.on("connect", callback);
  socket.on("disconnect", callback);
  return () => {
    socket.off("connect", callback);
    socket.off("disconnect", callback);
  };
}

// Rooms live in the server's memory. The host's browser keeps the settings and meeting time so it can
// bring them back if the server restarted.
const restoreKey = (roomId) => `lcr-room-${roomId}`;
function readRestore(roomId) {
  try {
    return JSON.parse(storage.get(restoreKey(roomId))) || {};
  } catch {
    return {};
  }
}

/** Escapes a string for use inside a CSS `content: "..."` value. */
const cssString = (value) => `"${String(value).replace(/[^\p{L}\p{N} ._-]/gu, (c) => `\\${c.codePointAt(0).toString(16)} `)}"`;

const canEditRole = (role) => role === "host" || role === "editor";

export default function Room() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { search } = useLocation();
  const validRoom = ROOM_ID_PATTERN.test(roomId);

  const [name, setName] = useState(() => storage.get("lcr-name"));
  const [nameInput, setNameInput] = useState("");
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState(null); // { message, code }
  const connected = useSyncExternalStore(subscribeToConnection, () => socket.connected);
  const [offlineLong, setOfflineLong] = useState(false);
  const [notice, setNotice] = useState("");

  const [me, setMe] = useState(null);
  const [users, setUsers] = useState([]);
  const [settings, setSettings] = useState(null);
  const [limits, setLimits] = useState(null);
  const preferences = useSettings();
  const [showPreferences, setShowPreferences] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [language, setLanguage] = useState("javascript");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [timer, setTimer] = useState(null);
  const [plan, setPlan] = useState(null); // planned start: { at, local } where local is on this device's clock
  const [output, setOutput] = useState(null);
  const [problems, setProblems] = useState([]);
  const [showChat, setShowChat] = useState(true);
  const [unread, setUnread] = useState(0);
  const [running, setRunning] = useState(false);
  const [stdin, setStdin] = useState("");
  const [copied, setCopied] = useState(false);

  const [collab, setCollab] = useState(null);
  const [editor, setEditor] = useState(null);
  const collabRef = useRef(null);
  const lastCodeRef = useRef(""); // lets the host restore the room if the server restarted
  const [retryCount, setRetryCount] = useState(0);

  // ---------- join the room and subscribe to room events ----------
  useEffect(() => {
    if (!name || !validRoom) return;

    const onTimer = (t) => setTimer({ ...t, localEnds: Date.now() + t.remaining * 1000 });

    const onPlan = ({ startsAt, startsIn }) => setPlan(startsAt ? { at: startsAt, local: Date.now() + startsIn } : null);
    const openDocument = (yState) => {
      collabRef.current?.destroy();
      collabRef.current = createCollab(socket, yState);
      setCollab(collabRef.current);
    };

    async function join() {
      const hostToken = storage.get(hostTokenKey(roomId)) || undefined;
      const draft = hostToken ? readDraft(roomId) : {};
      const res = await request("join-room", {
        roomId,
        name,
        clientKey,
        tabId,
        hostToken,
        restore: hostToken ? { ...readRestore(roomId), question: draft.question, language: draft.language } : undefined,
        lastCode: hostToken ? lastCodeRef.current || draft.code : undefined,
      });
      if (res.error) {
        setError({ message: res.error, code: res.code });
        return;
      }
      setError(null);
      setMe(res.me);
      setUsers(res.users);
      setMessages(res.messages);
      setSettings(res.settings);
      setLimits(res.limits);
      setLanguage(res.language);
      setQuestion(res.question || "");
      onTimer(res.timer);
      onPlan(res);
      openDocument(res.yState);
      setJoined(true);
    }

    const onConnect = () => join();
    const onChat = (msg) => setMessages((list) => [...list.slice(-199), msg]);
    const onChatUpdate = (msg) => setMessages((list) => list.map((m) => (m.id === msg.id ? msg : m)));
    const onChatRead = (reads) => setUsers((list) => list.map((u) => (u.id in reads ? { ...u, readSeq: reads[u.id] } : u)));
    const onSchedule = (next) => {
      onPlan(next);
      if (!next.content) return;
      // The meeting has started: guests now receive the question and the code.
      setLanguage(next.content.language);
      setQuestion(next.content.question);
      openDocument(next.content.yState);
    };
    const onRunStart = ({ by }) => setOutput({ pending: true, by, lines: [] });
    const onKicked = () => setError({ message: "The host removed you from this room.", code: "BANNED" });
    const onNotice = ({ text }) => setNotice(text);
    const onFatal = ({ message }) => setError({ message, code: "FATAL" });

    socket.on("connect", onConnect);
    socket.on("users", setUsers);
    socket.on("settings", setSettings);
    socket.on("question", setQuestion);
    socket.on("language-change", setLanguage);
    socket.on("chat", onChat);
    socket.on("chat-update", onChatUpdate);
    socket.on("chat-read", onChatRead);
    socket.on("timer", onTimer);
    socket.on("schedule", onSchedule);
    socket.on("run-start", onRunStart);
    socket.on("run-output", setOutput);
    socket.on("kicked", onKicked);
    socket.on("notice", onNotice);
    socket.on("fatal", onFatal);
    if (socket.connected) join();

    return () => {
      socket.off("connect", onConnect);
      socket.off("users", setUsers);
      socket.off("settings", setSettings);
      socket.off("question", setQuestion);
      socket.off("language-change", setLanguage);
      socket.off("chat", onChat);
      socket.off("chat-update", onChatUpdate);
      socket.off("chat-read", onChatRead);
      socket.off("timer", onTimer);
      socket.off("schedule", onSchedule);
      socket.off("run-start", onRunStart);
      socket.off("run-output", setOutput);
      socket.off("kicked", onKicked);
      socket.off("notice", onNotice);
      socket.off("fatal", onFatal);
      socket.emit("leave-room");
      collabRef.current?.destroy();
      collabRef.current = null;
    };
  }, [roomId, name, validRoom, retryCount]);

  // ---------- bind the editor to the shared document ----------
  useEffect(() => {
    if (!collab || !editor) return;
    const binding = new MonacoBinding(collab.ytext, editor.getModel(), new Set([editor]), collab.awareness);
    const remember = () => {
      lastCodeRef.current = collab.ytext.toString();
    };
    remember();
    collab.ytext.observe(remember);
    return () => {
      collab.ytext.unobserve(remember);
      binding.destroy();
    };
  }, [collab, editor]);

  const myself = users.find((u) => u.id === me?.id) || me; // the latest copy, e.g. after a role change
  const role = myself?.role;
  const isHost = role === "host";
  const waiting = !!plan && !isHost;
  const canEdit = canEditRole(role) && !waiting;

  // Publish my identity for cursor labels and drop cursors of people who left or can no longer edit.
  // Runs when people come and go (newcomers need the existing cursors), not on every read receipt.
  const myId = myself?.id;
  const everyone = users.map((u) => u.id).join();
  const editors = users.filter((u) => canEditRole(u.role)).map((u) => u.id).join();
  useEffect(() => {
    if (!collab || !myId) return;
    if (canEdit) collab.awareness.setLocalStateField("user", { id: myId });
    collab.removeGone(new Set(editors.split(",")));
  }, [collab, everyone, editors, myId, canEdit]);

  useEffect(() => {
    if (!isHost || !settings || !timer) return;
    const saved = readRestore(roomId);
    const next = { ...saved, settings };
    if (plan) Object.assign(next, { startsAt: plan.at, minutes: timer.duration / 60 });
    else if (saved.startsAt > Date.now() + 2000) delete next.startsAt; // cancelled, or started by hand
    else if (timer.running) next.minutes = timer.duration / 60; // the host added time
    storage.set(restoreKey(roomId), JSON.stringify(next));
  }, [isHost, settings, plan, timer, roomId]);

  // The host's browser keeps a copy of the question and code.
  useEffect(() => {
    if (!isHost || !collab) return;
    let timeout;
    const save = () => saveDraft(roomId, { code: collab.ytext.toString(), question, language });
    const later = () => {
      clearTimeout(timeout);
      timeout = setTimeout(save, 500);
    };
    later();
    collab.ytext.observe(later);
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timeout);
      collab.ytext.unobserve(later);
      window.removeEventListener("pagehide", save);
    };
  }, [isHost, collab, question, language, roomId]);
  useEffect(removeOldDrafts, []);

  // Remote cursor colours and name labels. Names and colours come from the server's user list,
  // never from other clients' awareness data, so they cannot inject CSS.
  const usersRef = useRef(users);
  useEffect(() => {
    usersRef.current = users;
  }, [users]);
  useEffect(() => {
    if (!collab) return;
    const style = document.createElement("style");
    document.head.appendChild(style);
    const draw = () => {
      const byId = new Map(usersRef.current.map((u) => [u.id, u]));
      style.textContent = [...collab.awareness.getStates()]
        .filter(([clientId, state]) => Number.isInteger(clientId) && clientId !== collab.doc.clientID && byId.has(state.user?.id))
        .map(([clientId, state]) => {
          const user = byId.get(state.user.id);
          const color = HEX_COLOR.test(user.color) ? user.color : "#94a3b8";
          return `
.yRemoteSelection-${clientId} { background: ${color}40; }
.yRemoteSelectionHead-${clientId} { position: absolute; border-left: 2px solid ${color}; height: 100%; box-sizing: border-box; }
.yRemoteSelectionHead-${clientId}::after { content: ${cssString(user.name)}; position: absolute; top: -1.3em; left: -2px; background: ${color}; color: #0f1117; font: 600 11px/1.3 system-ui, sans-serif; padding: 0 4px; border-radius: 3px 3px 3px 0; white-space: nowrap; pointer-events: none; }`;
        })
        .join("");
    };
    draw();
    collab.awareness.on("change", draw);
    const interval = setInterval(draw, 2000); // pick up name changes from the user list
    return () => {
      collab.awareness.off("change", draw);
      clearInterval(interval);
      style.remove();
    };
  }, [collab]);

  useEffect(() => (editor ? attachEditorHelp(editor) : undefined), [editor]);
  useEffect(() => {
    const size = indentSize(preferences, language);
    editor?.getModel()?.updateOptions({
      tabSize: size,
      indentSize: size,
      insertSpaces: true,
      bracketColorizationOptions: { enabled: preferences.bracketColors, independentColorPoolPerBracketType: false }, // belongs to the document, not the editor
    });
  }, [editor, preferences, language]);

  // Underline errors reported by the last run.
  useEffect(() => {
    const model = editor?.getModel();
    if (!model) return;
    if (output && !output.pending && output.language) showProblems(model, output.language, output.lines);
    else clearProblems(model);
  }, [editor, output]);
  useEffect(() => {
    const model = editor?.getModel();
    if (!model) return;
    const listener = onProblemsChange(() => setProblems(listProblems(model)));
    return () => listener.dispose();
  }, [editor]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "," || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      setShowPreferences(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Show the offline banner only if the connection is down for more than two seconds.
  useEffect(() => {
    const t = setTimeout(() => setOfflineLong(!connected), connected ? 0 : 2000);
    return () => clearTimeout(t);
  }, [connected]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  // The room is not open on the server yet, but the invite link says when it will be: keep trying.
  const linkPlan = error?.code === "ROOM_NOT_FOUND" ? planFromLink(search) : null;
  const keepTrying = !!linkPlan;
  useEffect(() => {
    if (!keepTrying) return;
    const id = setInterval(() => setRetryCount((n) => n + 1), 10_000);
    return () => clearInterval(id);
  }, [keepTrying]);

  const currentCode = () => collabRef.current?.ytext.toString() ?? "";

  function changeLanguage(next) {
    if (!canEdit) return;
    setLanguage(next);
    socket.emit("language-change", next);
    const label = LANGUAGES.find((l) => l.id === next)?.label || next;
    const replace =
      isTemplate(currentCode()) ||
      window.confirm(`Replace the current code with the ${label} starter template for everyone?\n\nOK: load the template\nCancel: keep the current code`);
    if (replace) collabRef.current?.replaceAll(TEMPLATES[next]);
  }

  async function run() {
    if (running || !joined || !canEdit) return;
    setRunning(true);
    setOutput({ pending: true, by: myself?.name, lines: [] });
    const res = await request("run", { language, code: currentCode(), stdin }, 60_000);
    setRunning(false);
    setOutput(res.error ? { lines: [{ type: "error", text: res.error }], ms: 0, language, by: myself?.name } : res);
  }
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });

  function onEditorMount(instance, monaco) {
    instance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current());
    setEditor(instance);
  }

  async function copyLink() {
    const link = inviteLink(roomId, plan, timer.duration / 60);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("Copy this link:", link);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(currentCode());
      setNotice("Code copied");
    } catch {
      setNotice("Your browser did not allow copying. Select the code and copy it instead.");
    }
  }

  function downloadCode() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([currentCode()], { type: "text/plain" }));
    link.download = `${language === "java" ? "Main" : "main"}.${{ javascript: "js", python: "py", c: "c", cpp: "cpp", java: "java" }[language]}`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function saveName(e) {
    e.preventDefault();
    const value = nameInput.trim();
    if (!value) return;
    storage.set("lcr-name", value);
    setName(value);
  }

  // ---------- early states ----------

  if (!validRoom) {
    return (
      <main className="home">
        <div className="card">
          <h2>Invalid room link</h2>
          <p className="muted">Check the link, or create a new room.</p>
          <button className="primary" onClick={() => navigate("/")}>
            Go to the home page
          </button>
        </div>
      </main>
    );
  }

  if (!name) {
    return (
      <main className="home">
        <form className="card" onSubmit={saveName}>
          <h2>
            Join room <code>{roomId}</code>
          </h2>
          <label htmlFor="name">Your name</label>
          <input id="name" autoFocus maxLength={24} autoComplete="name" value={nameInput} onChange={(e) => setNameInput(e.target.value)} placeholder="e.g. Sam" />
          <button className="primary" type="submit" disabled={!nameInput.trim()}>
            Join room
          </button>
        </form>
      </main>
    );
  }

  if (linkPlan) {
    return (
      <main className="home">
        <WaitingRoom plan={linkPlan} minutes={linkPlan.minutes} hostAway />
      </main>
    );
  }

  if (error) {
    const canRetry = error.code === "ROOM_NOT_FOUND" || error.code === "ROOM_FULL" || !error.code;
    return (
      <main className="home">
        <div className="card">
          <h2>Could not join the room</h2>
          <p className="error" role="alert">
            {error.message}
          </p>
          <div className="row-actions">
            {canRetry && (
              <button className="primary" onClick={() => { setError(null); setRetryCount((n) => n + 1); }}>
                Try again
              </button>
            )}
            <button onClick={() => navigate("/")}>Go to the home page</button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="room">
      {settings && !settings.allowScreenshots && !isHost && <ScreenGuard name={myself?.name || ""} />}
      {offlineLong && (
        <div className="offline" role="alert">
          Connection to the server lost. Reconnecting...
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      <header className="topbar">
        <a className="brand" href="/">
          <img src="/favicon.svg" alt="" width="22" height="22" />
          <span>Live Code Room</span>
        </a>
        <div className="roominfo">
          <span className={`dot ${connected ? "on" : ""}`} role="img" aria-label={connected ? "Connected" : "Reconnecting"} title={connected ? "Connected" : "Reconnecting..."} />
          <code title="Room id">{roomId}</code>
          <button onClick={copyLink} title="Copy the invite link">
            <Icon name={copied ? "check" : "link"} size={16} />
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
        <PeopleList users={users} me={me} />
        {joined && <VoiceCall users={users} me={myself} />}
        {timer && <Timer timer={timer} canControl={canEdit} onSetTime={isHost ? () => setShowSchedule(true) : null} />}
        <div className="icon-group">
          <button className="icon-btn" onClick={() => setShowChat(!showChat)} aria-pressed={showChat} aria-label={showChat ? "Hide chat" : `Show chat${unread ? `, ${unread} new` : ""}`} title={showChat ? "Hide chat" : "Show chat"}>
            <Icon name="chat" />
            {!showChat && unread > 0 && <span className="count">{unread > 9 ? "9+" : unread}</span>}
          </button>
          <ThemeButton />
          <button className="icon-btn" onClick={() => setShowPreferences(true)} aria-label="Settings" title="Settings (Ctrl/Cmd + ,)">
            <Icon name="gear" />
          </button>
        </div>
        {isHost && (
          <button className="settings-btn" onClick={() => setShowSettings(true)}>
            <Icon name="sliders" size={16} />
            Room settings
          </button>
        )}
        <button className="leave" onClick={() => navigate("/")} title="Leave the room">
          <Icon name="exit" size={16} />
          <span>Leave</span>
        </button>
      </header>
      {showPreferences && <SettingsPanel onClose={() => setShowPreferences(false)} />}
      {showSchedule && isHost && timer && <MeetingSchedule plan={plan} timer={timer} onClose={() => setShowSchedule(false)} />}
      {showSettings && isHost && settings && limits && <HostPanel users={users} settings={settings} limits={limits} onClose={() => setShowSettings(false)} />}

      {plan && isHost && <PlannedBar plan={plan} onChange={() => setShowSchedule(true)} />}

      <main className={showChat ? "workspace" : "workspace no-chat"}>
        {waiting && <WaitingRoom plan={plan} minutes={timer.duration / 60} />}
        <div className="editor-col" inert={waiting}>
          <Question question={question} isHost={isHost} />
          <div className="toolbar">
            <select value={language} onChange={(e) => changeLanguage(e.target.value)} aria-label="Language" disabled={!canEdit}>
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
            {canEdit ? (
              <span className="hint">Ctrl/Cmd + Enter to run</span>
            ) : (
              <span className="hint viewonly">You are a viewer: you can follow the code and chat. The host can give you edit access.</span>
            )}
            <button className="icon-btn" onClick={copyCode} aria-label="Copy code" title="Copy code">
              <Icon name="copy" />
            </button>
            <button className="icon-btn" onClick={downloadCode} aria-label="Download code" title="Download code">
              <Icon name="download" />
            </button>
            {canEdit && (
              <button className="run" onClick={run} disabled={running || !joined || !connected}>
                <Icon name="play" size={15} />
                {running ? "Running..." : "Run"}
              </button>
            )}
          </div>
          <div className="editor">
            <Editor
              theme={editorTheme(preferences)}
              language={language}
              onMount={onEditorMount}
              loading={<p className="muted">Loading editor...</p>}
              options={editorOptions(preferences, { readOnly: !canEdit })}
            />
          </div>
          <Output output={output} onClear={() => setOutput(null)} stdin={stdin} setStdin={setStdin} canRun={canEdit}>
            {preferences.showErrors && <Problems problems={problems} canEdit={canEdit} onGoTo={(p) => goToProblem(editor, p)} onFix={(p) => applyFix(editor, p)} />}
          </Output>
        </div>
        <Chat messages={messages} me={myself} users={users} hidden={!showChat} onUnread={setUnread} />
      </main>
    </div>
  );
}
