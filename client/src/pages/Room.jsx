// Room page: notes, files, editor, output, chat, voice call and timer.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import monaco from "../monaco";
import Editor from "@monaco-editor/react";
import { MonacoBinding } from "y-monaco";
import { createCollab } from "../collab";
import { APP_NAME } from "../brand";
import { draftFiles, readDraft, savedMeetings, saveDraft } from "../drafts";
import { applyFix, attachEditorHelp, clearProblems, goToProblem, listProblems, onProblemsChange, showProblems, trackProblems } from "../editorHelp";
import { formatTime, inviteLink, planFromLink } from "../meeting";
import { canRunFile, downloadFiles, languageOf, MAIN, MAX_FILES, MAX_TOTAL_CHARS } from "../project";
import { editorOptions, editorTheme, indentSize, useSettings } from "../settings";
import { clientKey, hostTokenKey, request, ROOM_ID_PATTERN, socket, storage, tabId } from "../socket";
import { LANGUAGES, TEMPLATES, isTemplate } from "../templates";
import Chat from "../components/Chat.jsx";
import FileTabs from "../components/FileTabs.jsx";
import Icon from "../components/Icon.jsx";
import HostPanel from "../components/HostPanel.jsx";
import MeetingSchedule from "../components/MeetingSchedule.jsx";
import Notes from "../components/Notes.jsx";
import Output from "../components/Output.jsx";
import PeopleList from "../components/PeopleList.jsx";
import Problems from "../components/Problems.jsx";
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
  const [notes, setNotes] = useState("");
  const [title, setTitle] = useState("");
  const [uploadKey, setUploadKey] = useState("");
  const [files, setFiles] = useState([{ id: MAIN, name: "main.js" }]);
  const [activeId, setActiveId] = useState(MAIN);
  const [messages, setMessages] = useState([]);
  const [timer, setTimer] = useState(null);
  const [plan, setPlan] = useState(null); // planned start: { at, local } where local is on this device's clock
  const [openedAt, setOpenedAt] = useState(null);
  const [closesAt, setClosesAt] = useState(null); // on this device's clock
  const [output, setOutput] = useState(null);
  const [problems, setProblems] = useState([]);
  const [showChat, setShowChat] = useState(true);
  const [unread, setUnread] = useState(0);
  const [running, setRunning] = useState(false);
  const [stdin, setStdin] = useState("");
  const [copied, setCopied] = useState(false);

  const [collab, setCollab] = useState(null);
  const [editor, setEditor] = useState(null);
  const [opened, setOpened] = useState(null); // { id, model } of the file in the editor
  const collabRef = useRef(null);
  const [retryCount, setRetryCount] = useState(0);

  // ---------- join the room and subscribe to room events ----------
  useEffect(() => {
    if (!name || !validRoom) return;

    const onTimer = (t) => setTimer({ ...t, localEnds: Date.now() + t.remaining * 1000 });

    const onPlan = (next) => {
      setPlan(next.startsAt ? { at: next.startsAt, local: Date.now() + next.startsIn } : null);
      setOpenedAt(next.openedAt);
      setClosesAt(next.closesIn === null ? null : Date.now() + next.closesIn);
    };
    const openDocument = (yState) => {
      collabRef.current?.destroy();
      collabRef.current = createCollab(socket, yState);
      setCollab(collabRef.current);
    };

    async function join() {
      const hostToken = storage.get(hostTokenKey(roomId)) || undefined;
      // If the server lost the room, the host brings back the files: from this page, or from the saved copy.
      const draft = hostToken ? readDraft(roomId) : {};
      const [main, ...others] = hostToken ? collabRef.current?.readFiles("javascript") || draftFiles(draft) : [];
      const res = await request("join-room", {
        roomId,
        name,
        clientKey,
        tabId,
        hostToken,
        restore: hostToken ? { ...readRestore(roomId), question: draft.question, language: draft.language, title: draft.title } : undefined,
        lastCode: main?.code,
        lastFiles: others.map((f) => ({ name: f.name, code: f.code })),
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
      setNotes(res.question || "");
      setTitle(res.title);
      setUploadKey(res.uploadKey);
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
      // The meeting has started: guests now receive the notes and the code.
      setLanguage(next.content.language);
      setNotes(next.content.question);
      openDocument(next.content.yState);
    };
    const onRunStart = ({ by }) => setOutput({ pending: true, by, lines: [] });
    const onKicked = () => setError({ message: "The host removed you from this room.", code: "BANNED" });
    const onClosed = () => setError({ message: "This meeting has ended.", code: "ROOM_CLOSED" });
    const onNotice = ({ text }) => setNotice(text);
    const onFatal = ({ message }) => setError({ message, code: "FATAL" });

    socket.on("connect", onConnect);
    socket.on("users", setUsers);
    socket.on("settings", setSettings);
    socket.on("question", setNotes);
    socket.on("language-change", setLanguage);
    socket.on("chat", onChat);
    socket.on("chat-update", onChatUpdate);
    socket.on("chat-read", onChatRead);
    socket.on("timer", onTimer);
    socket.on("schedule", onSchedule);
    socket.on("run-start", onRunStart);
    socket.on("run-output", setOutput);
    socket.on("kicked", onKicked);
    socket.on("room-closed", onClosed);
    socket.on("notice", onNotice);
    socket.on("fatal", onFatal);
    if (socket.connected) join();

    return () => {
      socket.off("connect", onConnect);
      socket.off("users", setUsers);
      socket.off("settings", setSettings);
      socket.off("question", setNotes);
      socket.off("language-change", setLanguage);
      socket.off("chat", onChat);
      socket.off("chat-update", onChatUpdate);
      socket.off("chat-read", onChatRead);
      socket.off("timer", onTimer);
      socket.off("schedule", onSchedule);
      socket.off("run-start", onRunStart);
      socket.off("run-output", setOutput);
      socket.off("kicked", onKicked);
      socket.off("room-closed", onClosed);
      socket.off("notice", onNotice);
      socket.off("fatal", onFatal);
      socket.emit("leave-room");
      collabRef.current?.destroy();
      collabRef.current = null;
    };
  }, [roomId, name, validRoom, retryCount]);

  // ---------- files: one editor document per opened file, bound to the shared text ----------
  useEffect(() => {
    if (!collab) return;
    const update = () => setFiles(collab.listFiles(language));
    update();
    return collab.onFiles(update);
  }, [collab, language]);
  const active = files.find((f) => f.id === activeId) || files[0]; // somebody may have deleted the open file
  const model = opened?.id === active.id ? opened.model : null; // null for a moment while switching files
  const fileLanguage = active.id === MAIN ? language : languageOf(active.name);

  const openRef = useRef(new Map()); // file id -> { model, binding }
  const viewsRef = useRef(new Map()); // file id -> cursor and scroll position
  useEffect(() => {
    if (!collab || !editor) return;
    const views = viewsRef.current;
    let file = openRef.current.get(active.id);
    if (!file) {
      const text = collab.textOf(active.id);
      const newModel = monaco.editor.createModel(text.toString(), "plaintext");
      newModel.setEOL(monaco.editor.EndOfLineSequence.LF); // positions must match the shared text on Windows too
      trackProblems(newModel);
      file = { model: newModel, binding: new MonacoBinding(text, newModel, new Set([editor]), collab.awareness) };
      openRef.current.set(active.id, file);
    }
    editor.setModel(file.model);
    editor.restoreViewState(views.get(active.id) || null);
    setOpened({ id: active.id, model: file.model });
    return () => {
      views.set(active.id, editor.saveViewState());
    };
  }, [collab, editor, active.id]);
  useEffect(() => {
    if (!collab || !editor) return;
    const open = openRef.current;
    return () => {
      for (const file of open.values()) {
        file.binding.destroy();
        file.model.dispose();
      }
      open.clear();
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
    const next = { ...saved, settings, openedAt: openedAt ?? undefined };
    if (plan) Object.assign(next, { startsAt: plan.at, minutes: timer.duration / 60 });
    else if (saved.startsAt > Date.now() + 2000) delete next.startsAt; // cancelled, or started by hand
    else if (timer.running) next.minutes = timer.duration / 60; // the host added time
    storage.set(restoreKey(roomId), JSON.stringify(next));
  }, [isHost, settings, plan, timer, openedAt, roomId]);

  // The host's browser keeps a copy of the notes and files.
  useEffect(() => {
    if (!isHost || !collab) return;
    let timeout;
    const save = () => {
      const [main, ...others] = collab.readFiles(language);
      saveDraft(roomId, { title, question: notes, language, code: main.code, files: others.map(({ name, code }) => ({ name, code })) });
    };
    const later = () => {
      clearTimeout(timeout);
      timeout = setTimeout(save, 500);
    };
    later();
    collab.doc.on("update", later);
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timeout);
      collab.doc.off("update", later);
      window.removeEventListener("pagehide", save);
    };
  }, [isHost, collab, notes, language, title, roomId]);
  useEffect(() => void savedMeetings(), []); // deletes old copies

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
    if (!model || model.isDisposed()) return;
    monaco.editor.setModelLanguage(model, fileLanguage);
    const size = indentSize(preferences, fileLanguage);
    model.updateOptions({
      tabSize: size,
      indentSize: size,
      insertSpaces: true,
      bracketColorizationOptions: { enabled: preferences.bracketColors, independentColorPoolPerBracketType: false }, // belongs to the document, not the editor
    });
  }, [model, preferences, fileLanguage]);

  // Underline errors reported by the last run, once the file that was run is open.
  const outputRef = useRef(null);
  const unmarkedRef = useRef(false);
  useEffect(() => {
    if (!model || model.isDisposed()) return;
    if (outputRef.current !== output) {
      outputRef.current = output;
      unmarkedRef.current = !!output && !output.pending && !!output.language;
      clearProblems();
    }
    if (!unmarkedRef.current || output.file !== active.name) return;
    unmarkedRef.current = false;
    showProblems(model, output.language, output.lines);
  }, [model, output, active.name]);
  useEffect(() => {
    if (!model) return;
    const refresh = () => setProblems(model.isDisposed() ? [] : listProblems(model));
    refresh();
    const listener = onProblemsChange(refresh);
    return () => listener.dispose();
  }, [model]);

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

  const currentCode = () => collabRef.current?.textOf(active.id).toString() ?? "";

  function changeLanguage(next) {
    if (!canEdit) return;
    shareLanguage(next);
    const label = LANGUAGES.find((l) => l.id === next)?.label || next;
    const replace =
      isTemplate(currentCode()) ||
      window.confirm(`Replace the current code with the ${label} starter template for everyone?\n\nOK: load the template\nCancel: keep the current code`);
    if (replace) collabRef.current?.replaceMain(TEMPLATES[next]);
  }

  function shareLanguage(next) {
    setLanguage(next);
    socket.emit("language-change", next);
  }

  // ---------- file actions ----------

  /** Adds a file and opens it. Returns false when there is no room for it. */
  function addFile(fileName, code) {
    const existing = collab.readFiles(language);
    const size = existing.slice(1).reduce((n, f) => n + f.code.length, code.length);
    if (existing.length > MAX_FILES || size > MAX_TOTAL_CHARS) {
      setNotice(existing.length > MAX_FILES ? `A room can have ${MAX_FILES + 1} files.` : "The files of this room are too large.");
      return false;
    }
    setActiveId(collab.addFile(fileName, code));
    return true;
  }

  function openAsMain(next, code) {
    if (!isTemplate(collab.textOf(MAIN).toString()) && !window.confirm(`Replace ${files[0].name} for everyone?`)) return;
    shareLanguage(next);
    collab.replaceMain(code);
    setActiveId(MAIN);
  }

  const download = () => downloadFiles(collabRef.current ? collabRef.current.readFiles(language) : draftFiles(readDraft(roomId)), title || "files");

  async function run() {
    if (running || !joined || !canEdit || !canRunFile(active.name)) return;
    setRunning(true);
    const others = collabRef.current.readFiles(language).filter((f) => f.id !== active.id);
    setOutput({ pending: true, by: myself?.name, lines: [] });
    const res = await request("run", { language: fileLanguage, file: active.name, files: others.map((f) => ({ name: f.name, code: f.code })), code: currentCode(), stdin }, 60_000);
    setRunning(false);
    setOutput(res.error ? { lines: [{ type: "error", text: res.error }], ms: 0, by: myself?.name } : res);
  }
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });

  function onEditorMount(instance) {
    instance.getModel()?.dispose(); // files bring their own documents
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

  if (error?.code === "ROOM_CLOSED") {
    return (
      <main className="home">
        <div className="card">
          <h2>This meeting has ended</h2>
          <div className="row-actions">
            {(collab || readDraft(roomId).code) && (
              <button className="primary" onClick={download}>
                <Icon name="download" />
                Download files
              </button>
            )}
            <button onClick={() => navigate("/")}>Create a new room</button>
          </div>
        </div>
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
          <span>{APP_NAME}</span>
        </a>
        <div className="roominfo">
          <span className={`dot ${connected ? "on" : ""}`} role="img" aria-label={connected ? "Connected" : "Reconnecting"} title={connected ? "Connected" : "Reconnecting..."} />
          {title && <b className="room-title">{title}</b>}
          <code title="Room id">{roomId}</code>
          <button onClick={copyLink} title="Copy the invite link">
            <Icon name={copied ? "check" : "link"} size={16} />
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
        <PeopleList users={users} me={me} />
        {joined && <VoiceCall users={users} me={myself} />}
        {timer && <Timer timer={timer} closing={closesAt ? `Room closes at ${formatTime(closesAt)}` : undefined} canControl={canEdit} onSetTime={isHost ? () => setShowSchedule(true) : null} />}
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
      {showSchedule && isHost && timer && <MeetingSchedule plan={plan} timer={timer} closesAt={closesAt} onClose={() => setShowSchedule(false)} />}
      {showSettings && isHost && settings && limits && <HostPanel users={users} settings={settings} limits={limits} onClose={() => setShowSettings(false)} />}

      {plan && isHost && <PlannedBar plan={plan} onChange={() => setShowSchedule(true)} />}

      <main className={showChat ? "workspace" : "workspace no-chat"}>
        {waiting && <WaitingRoom plan={plan} minutes={timer.duration / 60} />}
        <div className="editor-col" inert={waiting}>
          <Notes notes={notes} isHost={isHost} />
          <FileTabs
            files={files}
            activeId={active.id}
            canEdit={canEdit && !!collab}
            onSelect={setActiveId}
            onAdd={addFile}
            onOpenMain={openAsMain}
            onRename={(id, next) => collab.renameFile(id, next)}
            onRemove={(id) => collab.removeFile(id)}
            onDownload={download}
            onError={setNotice}
          />
          <div className="toolbar">
            {active.id === MAIN && (
              <select value={language} onChange={(e) => changeLanguage(e.target.value)} aria-label="Language" disabled={!canEdit}>
                {LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            )}
            <span className={canEdit ? "hint" : "hint viewonly"}>{!canEdit && "View only"}</span>
            <button className="icon-btn" onClick={copyCode} aria-label="Copy code" title="Copy code">
              <Icon name="copy" />
            </button>
            {canEdit && (
              <button className="run" onClick={run} disabled={running || !joined || !connected || !canRunFile(active.name)} title="Ctrl/Cmd + Enter">
                <Icon name="play" size={15} />
                {running ? "Running..." : "Run"}
              </button>
            )}
          </div>
          <div className="editor">
            <Editor
              theme={editorTheme(preferences)}
              onMount={onEditorMount}
              loading={<p className="muted">Loading editor...</p>}
              options={editorOptions(preferences, { readOnly: !canEdit })}
            />
          </div>
          <Output output={output} onClear={() => setOutput(null)} stdin={stdin} setStdin={setStdin} canRun={canEdit}>
            {preferences.showErrors && <Problems problems={problems} canEdit={canEdit} onGoTo={(p) => goToProblem(editor, p)} onFix={(p) => applyFix(editor, p)} />}
          </Output>
        </div>
        <Chat roomId={roomId} uploadKey={uploadKey} onError={setNotice} messages={messages} me={myself} users={users} hidden={!showChat} onUnread={setUnread} />
      </main>
    </div>
  );
}
