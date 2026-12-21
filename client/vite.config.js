import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { fileURLToPath } from "url";
import basicSsl from "@vitejs/plugin-basic-ssl";

const HTTPS = process.env.HTTPS === "1"; // `npm run dev:https`: test from a phone or another laptop (microphone access requires HTTPS)

export default defineConfig({
  plugins: [react(), ...(HTTPS ? [basicSsl()] : [])],
  resolve: {
    alias: [
      // monaco-editor 0.58 restricts deep imports through its "exports" map, but our imports (and y-monaco)
      // use "monaco-editor/esm/vs/...". Resolve those paths straight to the package files.
      { find: /^monaco-editor\/esm\/vs\//, replacement: fileURLToPath(new URL("./node_modules/monaco-editor/esm/vs/", import.meta.url)) },
    ],
  },
  server: {
    port: 5173,
    host: HTTPS ? true : "localhost", // in HTTPS mode, reachable from other devices on the network
    strictPort: true, // fail loudly instead of silently picking another port
    proxy: {
      "/socket.io": { target: "http://localhost:3001", ws: true }, // same origin in development, like production
      "/stickers": "http://localhost:3001",
      "/health": "http://localhost:3001",
      "/ice": "http://localhost:3001", // STUN/TURN servers for voice calls
    },
  },
  build: { chunkSizeWarningLimit: 6000, rollupOptions: { input: ["index.html", "about.html"] } }, // Monaco is large by nature
});
