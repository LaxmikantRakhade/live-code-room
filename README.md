# ⌨ Live Code Interview Room

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/LaxmikantRakhade/live-code-room)

A real-time collaborative coding room for technical interviews. Create a room, share the link, and both people write code in the same editor, run it in the browser, chat and follow a shared interview timer.

## ✨ Features

- **Rooms with shareable links:** create a room in one click; anyone with the link joins (up to 10 people)
- **Host controls:** the person who creates the room is the host (👑) and decides:
  - how many people can join (2–10)
  - how many **participants** there are (1–5): participants can edit the code and talk on the call
  - who is a participant and who is a **viewer** (read-only editor, can't talk)
  - whether viewers can **listen** to the call (listen-only WebRTC, no mic)
  - removing someone from the room (they can't rejoin)
  - all rules are enforced on the server; a page refresh doesn't create a duplicate user or lose your role
- **Conflict-free live editing (Yjs CRDT):** several people can type at the same time and nobody's text is lost; everyone sees the others' **cursors with names**
- **Monaco Editor:** the editor behind VS Code, bundled locally (no CDN)
- **Interview question box:** the host writes the question, everyone sees it
- **Run 5 languages: C, C++, Java, Python and JavaScript.** Code is compiled and run on the server with a 5-second time limit, a 64 KB output limit and clear compile errors, crashes and timeouts; the output is shown to everyone in the room
- **Program input (stdin)** box for `scanf`, `input()` and `Scanner`
- **Language templates:** switching language loads a ready Two Sum example in that language (asks first if you already changed the code)
- **Voice call (WebRTC):** talk while you code, peer-to-peer audio for up to 5 speakers, plus listen-only viewers, mute/unmute and a green ring on whoever is speaking
- **Chat** with typing indicator, join/leave messages and history for people who join late
- **Shared interview timer:** 15–90 minute presets, start/pause/reset synced for everyone (participants only)
- **Late joiners get the full state:** current code, language, chat history and timer
- **Auto-reconnect:** if the connection drops, the user rejoins the room automatically
- Responsive layout for laptop and mobile

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router, Monaco Editor |
| Real-time | Socket.IO (WebSocket), Yjs + y-monaco (CRDT) |
| Voice | WebRTC (peer-to-peer audio, Socket.IO for signaling) |
| Backend | Node.js, Express 5 |
| Code runner | Node `child_process` + gcc, g++, javac, python3, node (Docker) |

## 🧠 How it works

```
 Browser A ──┐                         ┌── Browser B
  (React)    │  y-update / chat /      │   (React)
             ├──── timer events ──────►│
             │      Socket.IO          │
             └──────► Node server ◄────┘
                      rooms Map: { Y.Doc, language, users, messages, timer }
```

1. The client emits `join-room` with the room id and name; the server replies with the room's current state.
2. Each edit produces a small Yjs update; it goes to the server, which applies it to its own copy of the document and relays it to the room. Because Yjs is a CRDT, concurrent edits merge to the same text everywhere.
3. The timer lives on the server (`endsAt`), so every screen shows the same time.
4. **Voice call:** each person opens a WebRTC connection to every other person in the call (mesh). Socket.IO only relays the offer, answer and ICE candidates; the audio goes directly between browsers.
5. **Run** sends the code to the server, which writes it to a temporary folder, compiles it if needed (C, C++, Java), runs it with the stdin, kills it after 5 seconds, and broadcasts the output to the room.

## 🚀 Run locally

```bash
npm run setup      # installs server + client
npm run dev        # starts both: open http://localhost:5173
npm test           # server tests (rooms, sync, roles, call, 5 languages)
```

Open http://localhost:5173, create a room, and open the link in a second tab or browser.

## ☁️ Deploy (Render, one service)

In production the Node server also serves the React build, so the whole app runs on one URL. The `Dockerfile` installs the compilers (gcc, g++, OpenJDK 17, Python 3) and runs the app as a non-root user; `render.yaml` deploys it as one Docker web service.

Locally, the runner uses whatever compilers are installed on your machine.

## 📁 Structure

```
client/src/
  pages/Home.jsx        create / join a room
  pages/Room.jsx        editor, run, sync
  components/Chat.jsx   chat + typing indicator
  components/Timer.jsx  shared timer
  components/Output.jsx run output
  components/VoiceCall.jsx WebRTC voice call
  components/HostPanel.jsx host settings and permissions
  components/Question.jsx  interview question
  collab.js             Yjs doc + sync over Socket.IO
  templates.js          languages + starter code
  socket.js             single Socket.IO connection
server/index.js         rooms, events, timer, serves the React build
server/runner.js        compiles and runs code with limits
server/test/            npm test
```

## 🔮 Possible next steps

- Stronger sandbox for the runner (separate container per run, e.g. Judge0 or Firecracker)
- TURN server so calls also connect on strict office/college networks
- Save rooms in a database
