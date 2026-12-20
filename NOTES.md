# 📒 Live Code Room: Notes (interview ke liye)

## 1. Socket.IO
**Kya hai:** server aur browser ke beech ek *hamesha khula* connection. Normal HTTP me browser puchta hai tab server jawab deta hai; Socket.IO me server khud bhi browser ko message bhej sakta hai (real-time).

```js
io.on("connection", (socket) => {              // naya user aaya
  socket.join("room1");                        // room me daala
  socket.on("chat", (text) => {                // user ne message bheja
    io.to("room1").emit("chat", text);         // room ke SAB logo ko (khud bhi)
    socket.to("room1").emit("chat", text);     // khud ko CHHOD ke sabko
  });
});
```

| Method | Kisko jaata hai |
|---|---|
| `socket.emit()` | sirf us ek user ko |
| `socket.to(room).emit()` | room me sabko, bhejne wale ko chhod ke |
| `io.to(room).emit()` | room me sabko |
| `io.emit()` | poore server pe sabko |

**Acknowledgement (reply):** `socket.emit("join-room", data, (res) => ...)` server ka jawab callback me aata hai, jaise HTTP response.

⭐ **Interview**
- *WebSocket vs HTTP polling?* Polling me browser baar-baar puchta hai (slow, zyada requests). WebSocket me ek connection khula rehta hai, dono taraf se turant message.
- *Socket.IO vs plain WebSocket?* Socket.IO auto-reconnect, rooms, events aur fallback (polling) deta hai.

## 2. Code sync: Yjs (CRDT)
Pehle poora code bhejte the ("last write wins"): do log ek saath type karein to ek ka likha mit jata tha. Ab **Yjs** use karte hain.

- Har browser ke paas ek `Y.Doc` hai, code usme `ytext` hai.
- Type karo → Yjs ek chhota **update** (sirf badlav) banata hai → `y-update` event se server → server apne doc me lagata hai aur baaki sabko bhejta hai.
- CRDT ka matlab: updates kisi bhi order me lagein, sabka text **same** ban jata hai. Dono ka likha bachta hai.
- `MonacoBinding` (y-monaco) editor aur `ytext` ko jodta hai. **Awareness** se dusron ka cursor + naam dikhta hai.
- Naya banda aaye to server `Y.encodeStateAsUpdate(doc)` bhejta hai (poora state ek baar).
- Loop nahi banta: bahar se aaya update `origin = "remote"` ke saath lagta hai, aur hum sirf apne (local) updates bhejte hain.

⭐ **Interview:** *OT vs CRDT?* OT (Google Docs) me server har operation ko transform karta hai, central server zaroori. CRDT (Yjs) me data structure hi aisa hai ki merge hamesha same result de, server sirf relay/store karta hai.

## 3. Code runner: 5 languages server pe
Browser sirf JavaScript chala sakta hai, isliye C, C++, Java, Python **server** pe chalte hain (`server/runner.js`).

**Steps:** temp folder banao → code file likho → compile (C: `gcc`, C++: `g++`, Java: `javac`) → run (`./main`, `java Main`, `python3`) → stdin bhejo → output wapas.

```js
const child = spawn("gcc", ["-o", "main", "main.c"], { cwd: dir, env });  // dusra program chalaya
child.stdout.on("data", (d) => (out += d));                              // output jama kiya
setTimeout(() => process.kill(-child.pid, "SIGKILL"), 5000);            // 5 sec me khatam nahi hua to maar do
child.stdin.end(stdin);                                                  // input bheja
```

**Safety (kyunki anjaan logo ka code chal raha hai):**
- 5 sec time limit (infinite loop), 64 KB output limit
- ek user ek waqt me ek run, poore server pe max 3
- program ko server ke secret env (API keys) nahi milte
- Docker me non-root user se chalta hai
- Java: `public class` ka naam kuch bhi ho, `Main` bana dete hain
- Crash pe signal batate hain: `SIGSEGV` = galat memory access, `SIGFPE` = zero se divide

⭐ **Interview**
- *Compile vs interpret?* C/C++ pehle machine code banta hai (compile), phir chalta hai. Python line-by-line interpreter chalata hai. Java bytecode banta hai, JVM chalata hai.
- *Exit code kya hai?* Program band hote waqt ek number deta hai: `0` = sab theek, kuch aur = error.
- *stdin / stdout / stderr?* Input, normal output, error output: teen alag "pipe".
- *Production me aur safe kaise?* Har run alag container me (Judge0, Firecracker, gVisor), memory/CPU limit, network band.

## 4. Timer sabka same kaise
Timer server pe hai: `endsAt = Date.now() + remaining * 1000`. Client ko sirf `remaining` milta hai, client apni ghadi se `localEnds` nikalta hai. Isse sabke phone/laptop ki ghadi alag ho tab bhi time same dikhta hai.

## 5. Voice call: WebRTC
**Kya hai:** browser se browser seedha audio/video bhejna (peer-to-peer). Awaaz server se nahi guzarti, isliye fast aur server pe load nahi.

**Signaling:** dono browser ko ek-dusre ka pata chahiye. Ye "chitthiyan" Socket.IO se jaati hain:
1. **Offer** (SDP): naya aane wala bolta hai "main ye audio format bhej sakta hoon"
2. **Answer** (SDP): dusra bolta hai "theek hai, main ye le sakta hoon"
3. **ICE candidates:** network ke raste (IP + port) jinse connect ho sakte hain

```js
const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] }); // connection
stream.getTracks().forEach((t) => pc.addTrack(t, stream));   // apna mic joda
const offer = await pc.createOffer();                        // offer banaya
await pc.setLocalDescription(offer);                         // apne paas save
socket.emit("signal", { to: id, data: { sdp: offer } });     // server se dusre ko bheja
pc.ontrack = (e) => (audio.srcObject = e.streams[0]);        // dusre ki awaaz aayi -> bajao
```

- **Mute:** `track.enabled = false`: connection chalu, bas awaaz khaali jaati hai.
- **Mesh:** har banda har dusre se juda (4 log = 6 connections). Chhote room ke liye theek; bade call ke liye **SFU** server (jaise mediasoup, LiveKit) lagta hai.
- **Speaking ring:** `AudioContext` + `AnalyserNode` se awaaz ka level naapa.

⭐ **Interview**
- *STUN vs TURN?* **STUN** sirf batata hai "tumhara public IP kya hai" (free, halka). **TURN** server awaaz relay karta hai jab seedha connection na bane (strict firewall), mehenga.
- *SDP kya hai?* Session Description Protocol: kaunsa codec, audio/video, format, ye sab ki jaankari.
- *WebRTC ke liye HTTPS kyun?* Mic/camera (`getUserMedia`) sirf secure page (https ya localhost) pe milta hai.
- *Socket.IO se hi awaaz kyun nahi bheji?* Server pe load + delay. WebRTC UDP pe seedha jaata hai, low latency.

## 6. Host, participants aur viewers
**Host kaun:** jo room me sabse pehle aaya (room banane wala). Browser ki ek **key** (`localStorage`) server ko jaati hai, isliye refresh ke baad bhi host wahi rehta hai.

| Role | Code edit | Call me bolna | Call sunna |
|---|---|---|---|
| 👑 Host | ✅ | ✅ | ✅ |
| ✏️🎙 Participant (max 5) | ✅ | ✅ | ✅ |
| 👀 Viewer | ❌ (readOnly) | ❌ | host ki marzi |

| Host setting | Range |
|---|---|
| Room me max log | 2 – 10 |
| Max participants | 1 – 5 |
| Viewers call sun sakte? | haan / nahi |

- Participant ki jagah khaali ho to naya banda participant, warna viewer.
- Limit kam ki to **baad me aaye** participant pehle viewer bante hain.
- Viewer call me **listen-only**: mic nahi maangte, `addTransceiver("audio", { direction: "recvonly" })` se sirf awaaz lete hain.

**Refresh pe count kyun badhta tha:** refresh pe naya socket turant aata hai, purana thodi der baad disconnect hota hai, beech me dono gine jaate the. **Fix:** har tab ki ek `tabId` (`sessionStorage`: refresh pe wahi, naye tab me nayi). Same `tabId` wala aaya to purana connection hata dete hain. "Gaye" message 4 sec ruk ke bhejte hain; itne me wapas aa gaya to koi message nahi.

| Storage | Kab tak | Yahan kis liye |
|---|---|---|
| `localStorage` | browser band karke bhi | host / permission ki key |
| `sessionStorage` | sirf us tab tak (refresh pe bachta) | tab ki pehchaan |

```js
socket.on("y-update", (update) => {
  if (!room.users.get(socket.id)?.participant) return; // viewer hai to ignore
  ...
});
```

⭐ **Interview**
- *Permission sirf frontend pe check karna kaafi hai?* **Nahi.** Koi bhi browser console se `socket.emit(...)` bhej sakta hai. Asli check **server** pe (yahan wahi kiya). Ise **authorization** kehte hain (kaun kya kar sakta hai), **authentication** se alag (tum kaun ho).
- *localStorage vs sessionStorage?* Upar table.

## 7. React concepts jo use hue
- `useEffect` cleanup: `return () => socket.off(...)` listener hatata hai, warna double listener.
- `useRef`: value jo badle to re-render na ho (editor, flags).
- `useSyncExternalStore`: bahar ki cheez (socket connected hai ya nahi) ko React state jaisa padhna.
- React Router: `/room/:roomId` → `useParams()` se id.

## 8. Security / limits
- Server pe sab input check: room id sirf `a-z 0-9 -`, naam 24 letter, message 500, code 100 KB, stdin 10 KB.
- Room me max 10 log (host kam kar sakta), khaali room 1 ghante baad delete (memory bachane ke liye).
- Dev me Vite proxy `/socket.io` ko 3001 pe bhejta hai, isliye browser ke liye sab same origin (CORS ki zarurat nahi).
- Monaco editor CDN se nahi, apne bundle se load hota hai (CDN block ho to bhi editor chalega).

## 8b. Testing
- `npm test`: server ke 10 tests (Node ka built-in `node:test`) jo nakli users (socket.io-client) se rooms, Yjs sync, limits, refresh, host/kick, call, chat/question/timer permissions, 5 languages aur galat data check karte hain.
- Browser test (puppeteer) se bhi check kiya: 2 users ek saath type, cursor, languages run, chat, call ka audio dono taraf, viewer read-only, kick.

## 9. Deploy
Production me Node server hi React ka `dist` folder serve karta hai → ek hi URL, CORS ki tension nahi. Render pe Docker se: `Dockerfile` me compilers (gcc, g++, Java, Python) install hote hain, app non-root user se chalta hai.

⭐ **Interview:** *Isko 1000 rooms ke liye scale kaise karoge?* Multiple servers + **Redis adapter** (Socket.IO ke messages sab servers me bante), rooms ka data Redis/DB me.
