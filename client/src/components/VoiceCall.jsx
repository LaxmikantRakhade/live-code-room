// Voice call for the host and editors. Audio flows peer to peer (WebRTC mesh);
// the server only relays signalling messages (offer, answer, ICE candidates). Viewers cannot join.
import { useEffect, useRef, useState } from "react";
import { createMic } from "../noiseFilter";
import { socket, storage } from "../socket";
import Icon from "./Icon.jsx";

const FALLBACK_ICE = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
let iceServers = FALLBACK_ICE;
fetch("/ice")
  .then((r) => r.json())
  .then((d) => {
    if (Array.isArray(d.iceServers) && d.iceServers.length) iceServers = d.iceServers;
  })
  .catch(() => {});

const canCallRole = (role) => role === "host" || role === "editor";

function micErrorMessage(err) {
  if (!window.isSecureContext || !navigator.mediaDevices) return "The microphone only works over HTTPS or on localhost.";
  if (err?.name === "NotAllowedError") return "Microphone access is blocked. Allow it from the address bar (site settings), then try again.";
  if (err?.name === "NotFoundError") return "No microphone was found. Connect one and try again.";
  if (err?.name === "NotReadableError") return "The microphone is in use by another app or tab. Close it and try again.";
  return `Could not open the microphone: ${err?.message || err}`;
}

/** Short two-tone chime. */
function chime(times = 2) {
  try {
    const ctx = new AudioContext();
    for (let i = 0; i < times; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = i % 2 ? 660 : 880;
      const t = ctx.currentTime + i * 0.25;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    }
    setTimeout(() => ctx.close(), times * 250 + 300);
  } catch {
    /* audio not available */
  }
}

/** Peak deviation from silence (0-128) in the analyser's current buffer. */
function level(analyser, buffer) {
  analyser.getByteTimeDomainData(buffer);
  let max = 0;
  for (const v of buffer) max = Math.max(max, Math.abs(v - 128));
  return max;
}

export default function VoiceCall({ users, me }) {
  const [inCall, setInCall] = useState(false);
  const [muted, setMuted] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [speaking, setSpeaking] = useState({});
  const [peerState, setPeerState] = useState({}); // peerId -> "connecting" | "connected" | "failed"
  const [needsUnlock, setNeedsUnlock] = useState(false); // autoplay was blocked by the browser
  const [micLevel, setMicLevel] = useState(0);
  const [silentMic, setSilentMic] = useState(false);
  const [mics, setMics] = useState([]);
  const [micId, setMicId] = useState("");
  const [noiseFilter, setNoiseFilter] = useState(() => storage.get("lcr-noise-filter") !== "off");
  const [filterAvailable, setFilterAvailable] = useState(true);
  const [ringDismissed, setRingDismissed] = useState(false);
  const inCallRef = useRef(false);

  const mic = useRef(null); // see createMic
  const rawMeter = useRef(null); // unfiltered input: filtered silence must not look like a dead microphone
  const localStream = useRef(null);
  const peers = useRef(new Map()); // peerId -> RTCPeerConnection
  const queues = useRef(new Map()); // peerId -> promise chain, so signals are applied in order
  const restarted = useRef(new Set()); // peers we already retried with an ICE restart
  const audios = useRef(new Map()); // peerId -> <audio>
  const audioBox = useRef(null);
  const meters = useRef(new Map()); // userId -> AnalyserNode
  const audioCtx = useRef(null);

  const allowed = canCallRole(me?.role);

  // ---------- speaking indicators ----------
  function addMeter(id, stream) {
    try {
      audioCtx.current ||= new AudioContext();
      audioCtx.current.resume().catch(() => {});
      const source = audioCtx.current.createMediaStreamSource(stream);
      const analyser = audioCtx.current.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser); // measured only, not played through the speakers
      meters.current.set(id, analyser);
    } catch {
      /* AudioContext not available */
    }
  }

  function attachMic(next) {
    mic.current?.stop();
    mic.current = next;
    localStream.current = next.stream;
    setFilterAvailable(next.filterAvailable);
    addMeter(me?.id, next.raw);
    rawMeter.current = meters.current.get(me?.id);
    addMeter(me?.id, next.stream);
  }

  useEffect(() => {
    if (!inCall) return;
    const buffer = new Uint8Array(256);
    let quietTicks = 0;
    const id = setInterval(() => {
      const next = {};
      for (const [uid, analyser] of meters.current) next[uid] = level(analyser, buffer) > 12;
      setSpeaking(next);
      const mine = meters.current.get(me?.id);
      if (mine) {
        const l = level(mine, buffer);
        setMicLevel(Math.min(100, Math.round(l * 2.5)));
        const input = rawMeter.current ? level(rawMeter.current, buffer) : l;
        quietTicks = input > 2 ? 0 : quietTicks + 1;
        setSilentMic(quietTicks > 40); // ~8 seconds of digital silence
      }
    }, 200);
    return () => clearInterval(id);
  }, [inCall, me?.id]);

  // ---------- peer connections ----------
  const setState = (peerId, state) => setPeerState((p) => ({ ...p, [peerId]: state }));

  function playAudio(audio) {
    audio
      .play()
      .then(() => setNeedsUnlock(false))
      .catch(() => setNeedsUnlock(true));
  }

  function createPeer(peerId, isOfferer = false) {
    const pc = new RTCPeerConnection({ iceServers });
    localStream.current?.getTracks().forEach((track) => pc.addTrack(track, localStream.current));

    pc.onicecandidate = (e) => {
      if (e.candidate) socket.emit("signal", { to: peerId, data: { candidate: e.candidate.toJSON() } });
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      let audio = audios.current.get(peerId);
      if (!audio) {
        audio = document.createElement("audio");
        audio.autoplay = true;
        audio.playsInline = true;
        audioBox.current?.appendChild(audio);
        audios.current.set(peerId, audio);
      }
      audio.srcObject = stream;
      playAudio(audio);
      addMeter(peerId, stream);
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === "connected") {
        setState(peerId, "connected");
        restarted.current.delete(peerId);
      } else if (s === "failed") {
        if (isOfferer && !restarted.current.has(peerId)) {
          restarted.current.add(peerId); // try once more over a fresh network path
          setState(peerId, "connecting");
          pc.restartIce();
          sendOffer(peerId, pc, true);
        } else {
          setState(peerId, "failed");
        }
      } else if (s === "connecting" || s === "new") {
        setState(peerId, "connecting");
      }
    };
    peers.current.set(peerId, pc);
    setState(peerId, "connecting");
    return pc;
  }

  async function sendOffer(peerId, pc, iceRestart = false) {
    try {
      await pc.setLocalDescription(await pc.createOffer({ iceRestart }));
      socket.emit("signal", { to: peerId, data: { sdp: pc.localDescription.toJSON() } });
    } catch (err) {
      console.warn("Failed to create an offer", err);
    }
  }

  function closePeer(peerId) {
    peers.current.get(peerId)?.close();
    peers.current.delete(peerId);
    queues.current.delete(peerId);
    const audio = audios.current.get(peerId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      audios.current.delete(peerId);
    }
    meters.current.delete(peerId);
    setPeerState((p) => {
      const next = { ...p };
      delete next[peerId];
      return next;
    });
  }

  function stopEverything({ notifyServer = true } = {}) {
    for (const id of [...peers.current.keys()]) closePeer(id);
    mic.current?.stop();
    mic.current = null;
    rawMeter.current = null;
    localStream.current = null;
    inCallRef.current = false;
    meters.current.clear();
    restarted.current.clear();
    audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
    if (notifyServer) socket.emit("call-leave");
  }

  function resetUi() {
    setInCall(false);
    setMuted(false);
    setSpeaking({});
    setPeerState({});
    setNeedsUnlock(false);
    setMicLevel(0);
    setSilentMic(false);
  }

  // ---------- signalling from the server ----------
  useEffect(() => {
    async function handle(from, data) {
      if (!inCallRef.current) return;
      let pc = peers.current.get(from);
      try {
        if (data.sdp?.type === "offer") {
          pc ||= createPeer(from);
          await pc.setRemoteDescription(data.sdp);
          await pc.setLocalDescription(await pc.createAnswer());
          socket.emit("signal", { to: from, data: { sdp: pc.localDescription.toJSON() } });
        } else if (data.sdp?.type === "answer" && pc) {
          await pc.setRemoteDescription(data.sdp);
        } else if (data.candidate && pc) {
          await pc.addIceCandidate(data.candidate).catch(() => {}); // stale candidates are harmless
        }
      } catch (err) {
        console.warn("Failed to apply a signal", err);
      }
    }
    function onSignal({ from, data }) {
      const previous = queues.current.get(from) || Promise.resolve();
      queues.current.set(
        from,
        previous.then(() => handle(from, data)),
      );
    }
    const onLeft = (id) => closePeer(id);
    const onDisconnect = () => {
      if (!inCallRef.current) return;
      stopEverything({ notifyServer: false });
      resetUi();
      setError("The connection dropped. Join the call again.");
    };
    const onEnded = ({ reason } = {}) => {
      stopEverything({ notifyServer: false });
      resetUi();
      setError(reason || "You have left the call.");
    };
    socket.on("signal", onSignal);
    socket.on("call-left", onLeft);
    socket.on("call-ended", onEnded);
    socket.on("disconnect", onDisconnect);
    return () => {
      socket.off("signal", onSignal);
      socket.off("call-left", onLeft);
      socket.off("call-ended", onEnded);
      socket.off("disconnect", onDisconnect);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => stopEverything({ notifyServer: false }), []); // eslint-disable-line react-hooks/exhaustive-deps

  // A viewer cannot stay in the call (the server also enforces this).
  useEffect(() => {
    if (!allowed && inCallRef.current) {
      stopEverything({ notifyServer: false });
      resetUi();
    }
  }, [allowed]); // eslint-disable-line react-hooks/exhaustive-deps

  async function openMic(deviceId) {
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    if (deviceId) audio.deviceId = { exact: deviceId };
    const stream = await navigator.mediaDevices.getUserMedia({ audio });
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => setMics(devices.filter((d) => d.kind === "audioinput")))
      .catch(() => {});
    setMicId(stream.getAudioTracks()[0]?.getSettings().deviceId || deviceId || "");
    return createMic(stream, noiseFilter);
  }

  async function joinCall() {
    if (!allowed) return;
    setError("");
    setJoining(true);
    setRingDismissed(true);
    audioCtx.current ||= new AudioContext(); // created inside the click so the browser allows audio
    try {
      attachMic(await openMic());
    } catch (err) {
      setJoining(false);
      setError(micErrorMessage(err));
      return;
    }
    socket.emit("call-join", ({ peers: ids, error: err } = {}) => {
      if (err) {
        stopEverything({ notifyServer: false });
        setJoining(false);
        setError(err);
        return;
      }
      inCallRef.current = true;
      setInCall(true);
      setMuted(false);
      setJoining(false);
      setSilentMic(false);
      for (const id of ids || []) sendOffer(id, createPeer(id, true)); // the newcomer calls everyone already in
    });
  }

  async function switchMic(deviceId) {
    try {
      const next = await openMic(deviceId);
      const track = next.stream.getAudioTracks()[0];
      track.enabled = !muted;
      for (const pc of peers.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "audio");
        await sender?.replaceTrack(track); // no renegotiation needed
      }
      attachMic(next);
      setError("");
    } catch (err) {
      setError(micErrorMessage(err));
    }
  }

  function unlockAudio() {
    audioCtx.current?.resume().catch(() => {});
    for (const audio of audios.current.values()) playAudio(audio);
  }

  function leaveCall() {
    stopEverything();
    resetUi();
  }

  function toggleNoiseFilter() {
    const next = !noiseFilter;
    setNoiseFilter(next);
    storage.set("lcr-noise-filter", next ? "on" : "off");
    mic.current?.setEnabled(next);
  }

  function toggleMute() {
    const next = !muted;
    localStream.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
    socket.emit("call-mute", next);
  }

  const members = users.filter((u) => u.inCall);
  const others = members.filter((u) => u.id !== me?.id);

  // Incoming-call banner: shown to the host and editors when a call starts while they are not in it.
  const callActive = members.length > 0;
  const showRing = allowed && !inCall && callActive && !ringDismissed;
  const [previousActive, setPreviousActive] = useState(callActive);
  if (previousActive !== callActive) {
    setPreviousActive(callActive);
    if (callActive) setRingDismissed(false);
  }
  useEffect(() => {
    if (showRing) chime(3);
  }, [showRing]);

  const states = others.map((u) => peerState[u.id]).filter(Boolean);
  const failed = states.filter((s) => s === "failed").length;
  const connecting = states.filter((s) => s === "connecting").length;

  return (
    <div className="call">
      <div ref={audioBox} hidden />
      {members.length > 0 && (
        <ul className="call-users" aria-label="In the call">
          {members.map((u) => {
            const state = u.id === me?.id ? "connected" : inCall ? peerState[u.id] : "";
            const status = u.muted ? " (muted)" : state === "connecting" ? " (connecting)" : state === "failed" ? " (could not connect)" : "";
            return (
              <li key={u.id} className={[speaking[u.id] && !u.muted ? "speaking" : "", state || ""].join(" ")} style={{ "--c": u.color }} title={`${u.name}${status}`}>
                {u.name[0]?.toUpperCase()}
                {u.muted && (
                  <span className="mute-badge" aria-hidden="true">
                    🔇
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!allowed ? (
        members.length > 0 && <span className="call-note">Voice call: host and editors only</span>
      ) : !inCall ? (
        <>
          <button className="call-btn" onClick={joinCall} disabled={joining}>
            <Icon name="phone" size={16} />
            {joining ? "Opening microphone..." : members.length ? `Join call (${members.length})` : "Start call"}
          </button>
          <button className="icon-btn" onClick={() => chime(2)} title="Test your speakers" aria-label="Test speakers">
            <Icon name="speaker" />
          </button>
        </>
      ) : (
        <>
          <span className="mic-meter" title="Microphone level" role="meter" aria-label="Microphone level" aria-valuenow={muted ? 0 : micLevel} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${muted ? 0 : micLevel}%` }} />
          </span>
          <button onClick={toggleMute} className={muted ? "muted-btn" : ""} aria-pressed={muted}>
            <Icon name={muted ? "micOff" : "mic"} size={16} />
            {muted ? "Unmute" : "Mute"}
          </button>
          {filterAvailable && (
            <button onClick={toggleNoiseFilter} aria-pressed={noiseFilter} title="Removes background noise from your microphone">
              Noise filter: {noiseFilter ? "on" : "off"}
            </button>
          )}
          {mics.length > 1 && (
            <select className="mic-select" value={micId} onChange={(e) => switchMic(e.target.value)} aria-label="Microphone">
              {mics.map((m, i) => (
                <option key={m.deviceId || i} value={m.deviceId}>
                  {m.label || `Microphone ${i + 1}`}
                </option>
              ))}
            </select>
          )}
          <button className="end-btn" onClick={leaveCall}>
            Leave call
          </button>
        </>
      )}

      {inCall && needsUnlock && (
        <button className="unlock-btn" onClick={unlockAudio}>
          Enable audio
        </button>
      )}
      {inCall && others.length === 0 && <span className="call-note">You are the only one in the call.</span>}
      {inCall && connecting > 0 && <span className="call-note">Connecting to {connecting}...</span>}
      {inCall && failed > 0 && (
        <span className="call-error">Could not connect to {failed} {failed === 1 ? "person" : "people"}; the network may block direct calls. Leave and rejoin, or try another network.</span>
      )}
      {inCall && !muted && silentMic && <span className="call-error">No sound from your microphone. Pick another microphone or check your system settings.</span>}
      {error && (
        <span className="call-error" role="alert">
          {error}
        </span>
      )}

      {showRing && (
        <div className="ring" role="alert">
          <span>
            <b>{members.map((u) => u.name).join(", ")}</b> {members.length > 1 ? "are" : "is"} in a call
          </span>
          <button className="call-btn" onClick={joinCall}>
            Join
          </button>
          <button onClick={() => setRingDismissed(true)}>Later</button>
        </div>
      )}
    </div>
  );
}
