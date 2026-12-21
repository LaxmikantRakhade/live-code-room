# Security

## What is protected

- **Roles are enforced on the server.** Only the host changes settings, roles and the question. Only the host and editors can edit, run code, control the timer or join the call.
- **Host access** needs a random token created by the server and stored in the host's browser. The server keeps only its hash.
- **Planned meetings**: the question and code are not sent to guests before the start.
- **Room lock**: while locked, only the host and browsers that were already in the room can join.
- **Requests** are validated, size-limited and rate-limited. Connections and room creation are limited per IP.
- **Browser**: strict Content Security Policy, same-origin socket connections, no third-party scripts.

## Code execution

Submitted programs run with a 5 second limit, 64 KB of output, an empty environment and CPU, memory, file-size and process limits. In Docker they run as a separate unprivileged user.

This is not a full sandbox. Programs share the container and can reach the network, and two programs running at the same time could read each other's files. Do not store secrets in the container, and use an isolated runner (gVisor, Firecracker, Judge0) before opening this to untrusted traffic at scale.

## Known limits

- Anyone with a room link can join until the room is full or the host locks it.
- Removing someone blocks their browser, not the person: clearing site data gets around it.
- "Allow screenshots: off" is a deterrent. A web page cannot block the operating system's capture tools, screen recorders or a phone camera.
- Rooms are held in memory and are lost when the server restarts. The host's browser can restore the code.

## Reporting

Please report vulnerabilities through a private GitHub security advisory on this repository.
