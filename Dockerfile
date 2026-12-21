FROM node:22-bookworm-slim AS build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client ./
RUN npm run build

FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc g++ libc6-dev python3 openjdk-17-jdk-headless \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --uid 10001 --user-group --no-create-home --shell /usr/sbin/nologin runner

WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server ./
COPY --from=build /app/client/dist /app/client/dist

# The server stays root only so it can start submitted programs as the unprivileged "runner" user.
# Sharing one user would let those programs kill the server or read its environment.
ENV NODE_ENV=production PORT=10000 TRUST_PROXY=1 RUNNER_UID=10001 RUNNER_GID=10001
EXPOSE 10000
CMD ["node", "index.js"]
