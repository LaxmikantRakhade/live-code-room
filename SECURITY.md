# Security

## What is protected

- **Roles are enforced on the server.** Only the host changes settings, roles, the notes and the meeting time. Only the host and editors can edit, run code or join the call.
- **Host access** needs a random token created by the server and stored in the host's browser. The server keeps only its hash.
- **Scheduled meetings**: the notes and code are not sent to guests before the start.
- **Meeting lock**: while locked, only the host and browsers that were already in the room can join.
- **Requests** are validated, size-limited and rate-limited. Connections and room creation are limited per IP.
- **Stickers**: uploading needs a key given only to people in the room. The server accepts PNG and WebP by content, up to 300 KB each and 6 MB per room, and serves them from memory in a sandbox under unguessable addresses.
- **Code files** have restricted names, so they cannot leave the temporary folder.
- **Browser**: strict Content Security Policy, same-origin socket connections, no third-party scripts.

## Code execution

Submitted programs run with a 5 second limit, 64 KB of output, an empty environment and CPU, memory, file-size and process limits. In Docker also:

- Programs that run at the same time have different unprivileged users, so they cannot read each other's files or reach the server process. Leftover processes and files are removed after each run.
- A system call filter (seccomp) blocks network connections, new namespaces, access to other processes and kernel features that ordinary programs do not need. A program cannot remove it, and does not start without it.

Programs still share one container and its kernel. Do not store secrets in the container, and use an isolated runner (gVisor, Firecracker, Judge0) before opening this to untrusted traffic at scale. Outside Docker, for example during local development, only the limits apply.

## Known limits

- Anyone with a room link can join until the room is full or the host locks it.
- Removing someone blocks their browser, not the person: clearing site data gets around it.
- "Allow screenshots: off" is a deterrent. A web page cannot block the operating system's capture tools, screen recorders or a phone camera.
- Rooms are held in memory and are lost when the server restarts. The host's browser can restore the code. It keeps that copy for 30 days, so delete it on a shared computer.

## Reporting

Please report vulnerabilities through a private GitHub security advisory on this repository.
