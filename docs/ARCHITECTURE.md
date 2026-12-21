# Architecture

One Node process serves the React build, handles Socket.IO events and runs code. Rooms live in memory.

## Editing

Each browser holds a Yjs document bound to Monaco. Edits are sent as small updates, applied to the server's copy and relayed to the room. Yjs is a CRDT, so concurrent edits converge to the same text without locking. Someone who joins late receives the full document once. Cursors use Yjs awareness.

## Files

A room has one main file, named after the language (`main.js`, `main.py`, `main.c`, `main.cpp`, `Main.java`), and up to ten more. All are part of the Yjs document: the main file is the text `code`, a map `files` holds id and name of the others, and each has a text `file:<id>`. Names are limited to letters, numbers, `-` and `_` plus an extension.

| Where | What | How long |
|---|---|---|
| Server memory | all files | until the meeting ends, or one hour after the last person left |
| The host's browser (`localStorage`) | a copy, saved while editing | 30 days, listed on the home page |
| The computer | downloads, as one file or `<room name>-<date>.zip` | up to the person |

Nothing is written to a database. A run copies the files to a temporary folder, which is deleted afterwards.

## Editor help and personal settings

Personal settings live in `localStorage` and never reach the server. Suggestions come from word lists per language and from the code itself. Auto-correction fixes swapped, missing or doubled letters in keywords and built-in names. It skips strings, comments, new names, words used elsewhere and words the person restored with undo. There is no language server: error underlines are read from the output of the last run, and the quick fix proposes the compiler's suggestion or the closest known word.

## Roles

| | Host | Editor | Viewer |
|---|---|---|---|
| Edit and run code | yes | yes | no |
| Voice call | yes | yes | no |
| Chat | yes | yes | yes |
| Notes, roles, limits, meeting time | yes | no | no |

Roles set by the host are remembered per browser. A tab id in `sessionStorage` lets a refreshed tab replace its old connection instead of appearing twice.

## Voice call

Audio goes directly between browsers over WebRTC. The server relays only offers, answers and ICE candidates, and only between call members. With at most five people a mesh is enough; larger calls would need an SFU. STUN is built in, and a TURN server can be configured for networks that block direct connections.

Before sending, the microphone passes through RNNoise (WebAssembly in an AudioWorklet), which keeps speech and removes background noise. If it cannot start, the plain microphone is used.

## Meeting time

A meeting lasts 30, 60, 90 or 120 minutes. The countdown starts when the meeting is created, or at a scheduled time up to seven days ahead. The server sends the remaining time, so different device clocks do not matter. It announces when five minutes are left, and the host can then add 30 minutes, up to two hours in total. At zero, or when the host ends the meeting, it closes for everyone and cannot be opened again; people can still download the files from the page they have open.

Until a scheduled start the server sends the notes, code, cursors and output to the host only; guests get a countdown and the chat. At the start they receive the full content in one event.

Meetings live in memory, so a scheduled one is lost when the server restarts or goes to sleep. The host's browser keeps the settings, times, notes and files, and restores them when the host opens the link again. The scheduled time is also part of the invite link, so guests still see the countdown and join as soon as the host is back.

## Chat

The server keeps the last 200 messages. Poll votes are stored per person, so a refresh does not allow a second vote. A sticker is drawn on a canvas in the browser, uploaded once as a PNG or WebP picture and sent by its id; it is deleted with its message or the room. People keep their own stickers in their browser.

## Code runner

Each run gets a temporary folder with the files of the meeting, is compiled if needed, executed with the given input and removed afterwards. At most two programs run at once (`RUNNER_MAX_PARALLEL`), each under its own user and behind a system call filter ([sandbox.c](../server/sandbox/sandbox.c)). The continuous integration builds the image and checks every language and the isolation (`server/test/languages.js`). See [SECURITY.md](../SECURITY.md) for its limits.

## Scaling

Running several instances would need shared room state and the Socket.IO Redis adapter. The runner should move to its own service first, since it uses the most CPU and memory.
