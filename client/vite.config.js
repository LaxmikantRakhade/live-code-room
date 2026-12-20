import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { fileURLToPath } from "url";
import basicSsl from "@vitejs/plugin-basic-ssl";

const HTTPS = process.env.HTTPS === "1"; // npm run dev:https: phone / dusre laptop se test (mic ke liye https zaroori)

export default defineConfig({
  plugins: [react(), ...(HTTPS ? [basicSsl()] : [])],
  resolve: {
    alias: [
      // monaco-editor 0.58 ka "exports" map "monaco-editor/esm/vs/..." paths ko block karta hai.
      // Hamare imports (aur y-monaco) yahi path use karte hain, isliye seedha package ki files pe bhejo.
      { find: /^monaco-editor\/esm\/vs\//, replacement: fileURLToPath(new URL("./node_modules/monaco-editor/esm/vs/", import.meta.url)) },
    ],
  },
  server: {
    port: 5173,
    host: HTTPS ? true : "localhost", // https mode me WiFi pe sab devices khol sakein
    strictPort: true, // 5173 busy ho to error do, chupke se dusre port pe mat jao
    proxy: {
      "/socket.io": { target: "http://localhost:3001", ws: true }, // socket ko server (3001) pe bhejo: ek hi URL se sab chale
      "/health": "http://localhost:3001",
      "/ice": "http://localhost:3001", // call ke STUN/TURN servers
    },
  },
  build: { chunkSizeWarningLimit: 6000 }, // monaco bada hai, warning mat do
});
