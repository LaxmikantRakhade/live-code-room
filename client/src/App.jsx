// Routes.
import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import Home from "./pages/Home.jsx";
import NotFound from "./pages/NotFound.jsx";

// The editor is large, so it is a separate download: the home page appears at once and fetches it as soon as somebody uses the page.
const loadRoom = () => import("./pages/Room.jsx");
const Room = lazy(loadRoom);
for (const event of ["pointermove", "pointerdown", "keydown"]) window.addEventListener(event, () => loadRoom().catch(() => {}), { once: true });

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<p className="home muted">Loading the room...</p>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/room/:roomId" element={<Room />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
