# Live Code Room: server + React build + compilers (C, C++, Java, Python, Node) ek hi image me
FROM node:22-bookworm-slim

# compilers install (C, C++, Java, Python)
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc g++ libc6-dev python3 openjdk-17-jdk-headless \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY . .
RUN npm run build && chown -R node:node /app

# root nahi, normal user se chalao (user ka code bhi isi user se chalega)
USER node
ENV NODE_ENV=production PORT=10000
EXPOSE 10000
CMD ["npm", "start"]
