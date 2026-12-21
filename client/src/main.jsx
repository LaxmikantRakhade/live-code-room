import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";

// After a new version is deployed, an open page may ask for a file that no longer exists: load the new version.
window.addEventListener("vite:preloadError", () => {
  if (Date.now() - Number(sessionStorage.getItem("lcr-reloaded") || 0) < 30_000) return;
  sessionStorage.setItem("lcr-reloaded", Date.now());
  window.location.reload();
});

// StrictMode is intentionally not used: in development it mounts effects twice, which joins and leaves
// the room twice and produces misleading "joined / left" chat messages.
createRoot(document.getElementById("root")).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
