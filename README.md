# Live Code Room

A real-time coding interview room. Create a room, share the link, and write and run code together.

**Live:** https://live-code-room.onrender.com (free hosting: the first load can take about a minute)

## Features

- Shared Monaco editor with live cursors and conflict-free editing (Yjs)
- Run C, C++, Java, Python and JavaScript with program input; output is shared with the room
- Voice call for the host and editors (WebRTC) with background noise removal (RNNoise)
- Up to 5 editors and 50 viewers per room
- Host controls: roles, limits, removing people, discouraging screenshots
- Planned meetings: choose 30 minutes to 2 hours and a start time when creating the room. Early guests see a countdown, and the question and code stay hidden from them until the start
- Chat with animated emoji, stickers, reactions, replies, editing, deleting, read receipts and text formatting
- Editor help: suggestions, snippets, names from your code, auto-correction, and a list of errors with one-click fixes
- Light and dark mode for the whole app, following the device by default
- Host can lock the room so nobody new joins; copy or download the code
- Accessibility: text size, high contrast, easier reading, reduced motion, screen reader mode and keyboard navigation
- Interview question and a shared timer
- Reconnects automatically and survives page refreshes

## Tech stack

React, Vite, Monaco Editor, Node.js, Express, Socket.IO, Yjs, WebRTC, Docker

## Run locally

Requires Node.js 20+. To run C, C++, Java or Python code, install `gcc`, `g++`, a JDK or `python3`.

```bash
npm run setup
npm run dev
```

Open http://localhost:5173. Use `npm run dev:https` to test the microphone from another device.

```bash
npm test
npm run lint
npm run build
```

## Configuration

All variables are optional.

| Variable | Purpose |
|---|---|
| `PORT` | Server port (default 3001) |
| `ALLOWED_ORIGINS` | Comma-separated origins allowed to connect (default: same host) |
| `TRUST_PROXY` | Set to `1` behind a reverse proxy (already set in the Docker image) |
| `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` | TURN server for calls on restrictive networks |

## Deploy

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/LaxmikantRakhade/live-code-room)

The Docker image contains the app and all compilers.

## Credits

Animated emoji: [Noto Emoji Animation](https://googlefonts.github.io/noto-emoji-animation/) by Google, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## More

- [Architecture](docs/ARCHITECTURE.md)
- [Security](SECURITY.md)
