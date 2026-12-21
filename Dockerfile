FROM node:22-bookworm-slim AS build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client ./
RUN npm run build

FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc g++ libc6-dev python3 python3-numpy \
 && rm -rf /var/lib/apt/lists/*
COPY --from=eclipse-temurin:21-jdk-jammy /opt/java/openjdk /opt/java
RUN rm -rf /opt/java/jmods /opt/java/lib/src.zip && ln -s /opt/java/bin/java /opt/java/bin/javac /usr/local/bin/
# Compiling <bits/stdc++.h> ahead of time makes C++ programs start much sooner. The options must match server/src/runner.js.
RUN header="$(find /usr/include -path '*bits/stdc++.h' | head -1)" && g++ -O2 -std=c++20 -x c++-header "$header" -o "$header.gch"

WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server ./
RUN gcc -O2 -Wall -Werror -o /usr/local/bin/sandbox sandbox/sandbox.c
COPY --from=build /app/client/dist /app/client/dist

# The server stays root only so it can start submitted programs as unprivileged users (10001 and up).
# Sharing one user would let those programs kill the server or read its environment.
ENV NODE_ENV=production PORT=10000 TRUST_PROXY=1 RUNNER_UID=10001 RUNNER_FILTER=/usr/local/bin/sandbox
EXPOSE 10000
CMD ["node", "index.js"]
