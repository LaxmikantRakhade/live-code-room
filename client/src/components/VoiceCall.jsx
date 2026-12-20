// Voice call: WebRTC se awaaz seedha ek browser se dusre browser (peer-to-peer)
// Server sirf "signal" (offer / answer / ICE) pahunchata hai, awaaz server se nahi guzarti
import { useEffect, useRef, useState } from "react";
import { socket } from "../socket";

const FALLBACK_ICE = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }]; // STUN: apna public address pata karne ke liye
let iceServers = FALLBACK_ICE;
fetch("/ice").then((r) => r.json()).then((d) => { if (d.iceServers?.length) iceServers = d.iceServers; }).catch(() => {}); // server se STUN/TURN list (TURN ho to strict network pe bhi chale)

// mic error ko seedhi bhasha me samjhao
function micError(err) {
  if (!window.isSecureContext || !navigator.mediaDevices) return "Mic sirf https ya localhost pe chalta hai. Dusre device se test karna ho to `npm run dev:https` chalao.";
  if (err?.name === "NotAllowedError") return "Mic ki permission block hai. Address bar me 🔒 / 🎙 icon dabao → Microphone: Allow → page refresh karo.";
  if (err?.name === "NotFoundError") return "Koi mic nahi mila. Mic/earphone lagao.";
  if (err?.name === "NotReadableError") return "Mic kisi aur app (Zoom / Meet / dusra tab) me busy hai. Use band karo.";
  return "Mic nahi khula: " + (err?.message || err);
}

// chhoti si "tring" awaaz (call aayi / speaker test) bina kisi file ke
function beep(times = 2) {
  try {
    const ctx = new AudioContext();
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = i % 2 ? 660 : 880;
      const t = ctx.currentTime + i * 0.25;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.22);
    }
    setTimeout(() => ctx.close(), times * 250 + 300);
  } catch { /* awaaz nahi bana paye to chhodo */ }
}

const level = (an, buf) => { // analyser se awaaz ka level (0 - 128)
  an.getByteTimeDomainData(buf);
  let max = 0;
  for (const v of buf) max = Math.max(max, Math.abs(v - 128)); // 128 = khamoshi
  return max;
};

export default function VoiceCall({ users, me, viewersCanListen }) {
  const [inCall, setInCall] = useState(false); // main call me hoon?
  const [muted, setMuted] = useState(false); // mera mic band?
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [speaking, setSpeaking] = useState({}); // kaun bol raha hai { id: true }
  const [listenOnly, setListenOnly] = useState(false); // main sirf sun raha hoon (viewer)?
  const [peerState, setPeerState] = useState({}); // { id: "connecting" | "connected" | "failed" }
  const [needsUnlock, setNeedsUnlock] = useState(false); // browser ne awaaz block ki? (autoplay)
  const [micLevel, setMicLevel] = useState(0); // mera mic kitna zor se sun raha (0-100)
  const [silentMic, setSilentMic] = useState(false); // mic se kuch aa hi nahi raha?
  const [mics, setMics] = useState([]); // laptop ke mic
  const [micId, setMicId] = useState(""); // chuna hua mic
  const [ringDismissed, setRingDismissed] = useState(false); // "call aayi" banner band kiya?
  const inCallRef = useRef(false); // signal aaye tab turant pata chale ki main call me hoon

  const localStream = useRef(null); // mera mic
  const peers = useRef(new Map()); // userId -> RTCPeerConnection
  const queues = useRef(new Map()); // userId -> promise (signal ek ke baad ek lagao)
  const restarted = useRef(new Set()); // jinke saath ek baar dobara try kar chuke
  const audios = useRef(new Map()); // userId -> <audio> (dusre ki awaaz)
  const audioBox = useRef(null); // <audio> isi div me rehte hain (page me hon to har browser bajata hai)
  const meters = useRef(new Map()); // userId -> analyser (awaaz ka level)
  const audioCtx = useRef(null);

  // ---------- awaaz ka level naapo (bolne wale ke aage hara ring) ----------
  function addMeter(id, stream) {
    try {
      audioCtx.current ||= new AudioContext();
      audioCtx.current.resume().catch(() => {}); // kabhi "suspended" me shuru hota hai
      const src = audioCtx.current.createMediaStreamSource(stream);
      const an = audioCtx.current.createAnalyser();
      an.fftSize = 512;
      src.connect(an); // sirf naapne ke liye, speaker me nahi bhejte
      meters.current.set(id, an);
    } catch { /* AudioContext na ho to chhodo */ }
  }

  useEffect(() => {
    if (!inCall) return;
    const buf = new Uint8Array(256);
    let quietFor = 0;
    const id = setInterval(() => { // har 200ms me check
      const next = {};
      for (const [uid, an] of meters.current) next[uid] = level(an, buf) > 12; // thoda zor se = bol raha hai
      setSpeaking(next);
      const mine = meters.current.get(me?.id);
      if (mine) {
        const l = level(mine, buf);
        setMicLevel(Math.min(100, Math.round(l * 2.5)));
        quietFor = l > 2 ? 0 : quietFor + 1; // bilkul zero = mic se kuch nahi aa raha
        setSilentMic(quietFor > 40); // 8 sec se bilkul chup
      }
    }, 200);
    return () => clearInterval(id);
  }, [inCall, me?.id]);

  // ---------- ek user ke saath connection banao ----------
  function setState(peerId, s) { setPeerState((p) => ({ ...p, [peerId]: s })); }

  function playAudio(audio) {
    audio.play().then(() => setNeedsUnlock(false)).catch(() => setNeedsUnlock(true)); // block hua to button dikhao
  }

  function createPeer(peerId, offerer = false) { // offerer = main pehle offer bhej raha hoon
    const pc = new RTCPeerConnection({ iceServers });
    if (localStream.current) localStream.current.getTracks().forEach((t) => pc.addTrack(t, localStream.current)); // apna mic bhejo
    else if (offerer) pc.addTransceiver("audio", { direction: "recvonly" }); // viewer: mic nahi, sirf awaaz lena

    pc.onicecandidate = (e) => { // network ka rasta mila, dusre ko batao
      if (e.candidate) socket.emit("signal", { to: peerId, data: { candidate: e.candidate } });
    };
    pc.ontrack = (e) => { // dusre ki awaaz aayi
      const stream = e.streams[0] || new MediaStream([e.track]);
      let audio = audios.current.get(peerId);
      if (!audio) {
        audio = document.createElement("audio");
        audio.autoplay = true; audio.playsInline = true;
        audioBox.current?.appendChild(audio);
        audios.current.set(peerId, audio);
      }
      audio.srcObject = stream; // speaker pe bajao
      playAudio(audio);
      addMeter(peerId, stream);
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === "connected") { setState(peerId, "connected"); restarted.current.delete(peerId); }
      else if (s === "failed") {
        if (offerer && !restarted.current.has(peerId)) { // ek baar naye raste se try karo (ICE restart)
          restarted.current.add(peerId);
          setState(peerId, "connecting");
          pc.restartIce();
          sendOffer(peerId, pc, true);
        } else setState(peerId, "failed");
      } else if (s === "connecting" || s === "new") setState(peerId, "connecting");
    };
    peers.current.set(peerId, pc);
    setState(peerId, "connecting");
    return pc;
  }

  async function sendOffer(peerId, pc, iceRestart = false) {
    try {
      await pc.setLocalDescription(await pc.createOffer({ iceRestart }));
      socket.emit("signal", { to: peerId, data: { sdp: pc.localDescription } });
    } catch (err) { console.warn("offer error", err); }
  }

  function closePeer(peerId) { // ek user ka connection band
    peers.current.get(peerId)?.close();
    peers.current.delete(peerId);
    queues.current.delete(peerId);
    const audio = audios.current.get(peerId);
    if (audio) { audio.srcObject = null; audio.remove(); audios.current.delete(peerId); }
    meters.current.delete(peerId);
    setPeerState((p) => { const n = { ...p }; delete n[peerId]; return n; });
  }

  // ---------- server se aane wale signal ----------
  useEffect(() => {
    async function handle(from, data) {
      if (!inCallRef.current) return; // main call me nahi hoon
      let pc = peers.current.get(from);
      try {
        if (data.sdp?.type === "offer") { // kisi ne offer bheja (naya aaya, ya dobara try)
          pc ||= createPeer(from);
          await pc.setRemoteDescription(data.sdp);
          await pc.setLocalDescription(await pc.createAnswer()); // jawab banaya
          socket.emit("signal", { to: from, data: { sdp: pc.localDescription } });
        } else if (data.sdp?.type === "answer" && pc) { // mere offer ka jawab
          await pc.setRemoteDescription(data.sdp);
        } else if (data.candidate && pc) { // network ka rasta
          await pc.addIceCandidate(data.candidate).catch(() => {}); // purana/galat candidate ho to chhodo
        }
      } catch (err) { console.warn("signal error", err); }
    }
    // ek user ke signal ek ke baad ek (offer poora lage, tabhi candidate)
    function onSignal({ from, data }) {
      const prev = queues.current.get(from) || Promise.resolve();
      queues.current.set(from, prev.then(() => handle(from, data)));
    }
    const onLeft = (id) => closePeer(id); // koi call se gaya
    const onDisconnect = () => { // mera internet gaya: call band, wapas aake dobara join karna hoga
      if (!inCallRef.current) return;
      stopEverything(false);
      resetUi();
      setError("Connection toota, call dobara join karo");
    };
    const onForceEnd = (reason) => { // host ne call se nikala
      stopEverything(false);
      resetUi();
      setError(reason || "Aapko call se hata diya gaya");
    };
    socket.on("signal", onSignal);
    socket.on("call-left", onLeft);
    socket.on("call-force-end", onForceEnd);
    socket.on("disconnect", onDisconnect);
    return () => { socket.off("signal", onSignal); socket.off("call-left", onLeft); socket.off("disconnect", onDisconnect); socket.off("call-force-end", onForceEnd); };
  }, []);

  // page chhoda to call band
  useEffect(() => () => stopEverything(false), []);

  async function openMic(deviceId) { // mic kholo (chuna hua ya default)
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    if (deviceId) audio.deviceId = { exact: deviceId };
    const stream = await navigator.mediaDevices.getUserMedia({ audio });
    navigator.mediaDevices.enumerateDevices().then((d) => setMics(d.filter((x) => x.kind === "audioinput"))).catch(() => {}); // permission ke baad hi naam milte hain
    setMicId(stream.getAudioTracks()[0]?.getSettings().deviceId || deviceId || "");
    return stream;
  }

  async function joinCall() {
    setError(""); setJoining(true); setRingDismissed(true);
    audioCtx.current ||= new AudioContext(); // click ke andar banao: browser awaaz allow karta hai
    if (me?.participant) { // participant: mic chahiye
      try {
        localStream.current = await openMic();
      } catch (err) {
        setJoining(false);
        return setError(micError(err));
      }
      addMeter(me?.id, localStream.current); // mera level bhi
    }
    socket.emit("call-join", async ({ peers: ids, listenOnly: lo, error: err } = {}) => { // server ne bataya kaun pehle se call me hai
      if (err) { // permission nahi
        stopEverything(false);
        setJoining(false);
        return setError(err);
      }
      inCallRef.current = true;
      setInCall(true); setMuted(false); setJoining(false); setListenOnly(!!lo); setSilentMic(false);
      for (const id of ids || []) sendOffer(id, createPeer(id, true)); // naya aane wala sabko offer bhejta hai
    });
  }

  async function switchMic(deviceId) { // call ke beech mic badlo
    try {
      const stream = await openMic(deviceId);
      const track = stream.getAudioTracks()[0];
      track.enabled = !muted;
      for (const pc of peers.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "audio");
        await sender?.replaceTrack(track); // bina dobara connect kiye naya mic
      }
      localStream.current?.getTracks().forEach((t) => t.stop());
      localStream.current = stream;
      addMeter(me?.id, stream);
      setError("");
    } catch (err) { setError(micError(err)); }
  }

  function unlockAudio() { // browser ne block kiya tha: click pe chalu
    audioCtx.current?.resume().catch(() => {});
    for (const a of audios.current.values()) playAudio(a);
  }

  function stopEverything(notify = true) { // call band, mic band
    for (const id of [...peers.current.keys()]) closePeer(id);
    localStream.current?.getTracks().forEach((t) => t.stop()); // mic ki laal light band
    localStream.current = null;
    inCallRef.current = false;
    meters.current.clear();
    restarted.current.clear();
    audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
    if (notify) socket.emit("call-leave");
  }

  function resetUi() {
    setInCall(false); setMuted(false); setSpeaking({}); setPeerState({}); setNeedsUnlock(false); setMicLevel(0); setSilentMic(false);
  }

  function leaveCall() {
    stopEverything();
    resetUi();
  }

  function toggleMute() {
    const next = !muted;
    localStream.current?.getAudioTracks().forEach((t) => { t.enabled = !next; }); // mic ki awaaz band/chalu
    setMuted(next);
    socket.emit("call-mute", next); // sabko dikhe ki mute hai
  }

  const speakers = users.filter((u) => u.inCall && !u.listenOnly); // call me bolne wale
  const listeners = users.filter((u) => u.inCall && u.listenOnly).length; // sirf sun rahe
  const isParticipant = !!me?.participant; // participant = bol sakta
  const blocked = !isParticipant && !viewersCanListen; // viewer aur sunna band
  const others = speakers.filter((u) => u.id !== me?.id);

  // ---------- "call aayi" banner + tring (jab koi call shuru kare aur main bahar hoon) ----------
  const callActive = speakers.length > 0;
  const showRing = !inCall && callActive && !ringDismissed && !blocked;
  const [prevActive, setPrevActive] = useState(callActive);
  if (prevActive !== callActive) { // call shuru / khatam hui: banner dobara dikhe
    setPrevActive(callActive);
    if (callActive) setRingDismissed(false);
  }
  useEffect(() => { if (showRing) beep(3); }, [showRing]);

  // connection ki halat (main call me hoon tab)
  const states = others.map((u) => peerState[u.id]).filter(Boolean);
  const failed = states.filter((s) => s === "failed").length;
  const connecting = states.filter((s) => s === "connecting").length;

  let label = "📞 Call shuru karo"; // button pe kya likha ho
  if (!isParticipant) label = blocked ? "🔇 Call sunne ki permission nahi" : "🎧 Call suno";
  else if (speakers.length) label = `📞 Call join karo (${speakers.length})`;

  return (
    <div className="call">
      <div ref={audioBox} hidden /> {/* dusron ki awaaz yahan bajti hai */}
      {speakers.length > 0 && (
        <ul className="call-users" aria-label="Call me">
          {speakers.map((u) => {
            const st = u.id === me?.id ? "connected" : inCall ? peerState[u.id] : "";
            return (
              <li key={u.id} className={[speaking[u.id] && !u.muted ? "speaking" : "", st || ""].join(" ")} style={{ "--c": u.color }}
                title={`${u.name}${u.muted ? " (mute)" : ""}${st === "connecting" ? " · jud raha..." : st === "failed" ? " · connect nahi hua" : ""}`}>
                {u.name[0]?.toUpperCase()}{u.muted && <span className="mute-badge">🔇</span>}
              </li>
            );
          })}
        </ul>
      )}
      {listeners > 0 && <span className="listeners" title="Viewers jo call sun rahe hain">🎧 {listeners}</span>}
      {!inCall ? (
        <>
          <button className="call-btn" onClick={joinCall} disabled={joining || blocked}
            title={blocked ? "Host ne viewers ka call sunna band kiya hai" : isParticipant ? "Voice call: bolo aur suno" : "Sirf sun sakte ho (viewer)"}>
            {joining ? "Mic khul raha..." : label}
          </button>
          <button className="icon-btn" onClick={() => beep(2)} title="Speaker test: 'tring' sunai de to speaker theek hai" aria-label="Speaker test">🔊</button>
        </>
      ) : (
        <>
          {listenOnly
            ? <span className="listening">🎧 Sun rahe ho</span>
            : <>
                <span className="mic-meter" title="Aapka mic: bolo to ye hilna chahiye" aria-label="Mic level"><i style={{ width: (muted ? 0 : micLevel) + "%" }} /></span>
                <button onClick={toggleMute} className={muted ? "muted-btn" : ""} aria-pressed={muted}>{muted ? "🔇 Unmute" : "🎙 Mute"}</button>
                {mics.length > 1 && (
                  <select className="mic-select" value={micId} onChange={(e) => switchMic(e.target.value)} aria-label="Mic chuno">
                    {mics.map((m, i) => <option key={m.deviceId || i} value={m.deviceId}>{m.label || `Mic ${i + 1}`}</option>)}
                  </select>
                )}
              </>}
          <button className="end-btn" onClick={leaveCall}>Call chhodo</button>
        </>
      )}
      {inCall && needsUnlock && <button className="unlock-btn" onClick={unlockAudio}>🔊 Awaaz chalu karo</button>}
      {inCall && others.length === 0 && !listenOnly && <span className="call-note">⏳ Call me abhi sirf aap ho. Dusre ko "Call join karo" dabana hoga.</span>}
      {inCall && connecting > 0 && <span className="call-note">🔄 {connecting} se jud rahe hain...</span>}
      {inCall && failed > 0 && <span className="call-error">⚠️ {failed} se connect nahi hua (network block). Dono "Call chhodo" → dobara join karo, ya same WiFi try karo.</span>}
      {inCall && !muted && !listenOnly && silentMic && <span className="call-error">🎙 Aapke mic se awaaz nahi aa rahi. Dusra mic chuno ya system settings me mic check karo.</span>}
      {error && <span className="call-error">{error}</span>}
      {showRing && (
        <div className="ring" role="alert">
          <span>📞 <b>{speakers.map((u) => u.name).join(", ")}</b> call pe {speakers.length > 1 ? "hain" : "hai"}</span>
          <button className="call-btn" onClick={joinCall}>{isParticipant ? "Join karo" : "Suno"}</button>
          <button onClick={() => setRingDismissed(true)}>Baad me</button>
        </div>
      )}
    </div>
  );
}
