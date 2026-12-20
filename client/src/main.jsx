import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom"; // alag-alag page (URL) ke liye
import "./monaco"; // editor apne app se load (CDN nahi)
import "./index.css";
import Home from "./pages/Home.jsx";
import Room from "./pages/Room.jsx";

createRoot(document.getElementById("root")).render(
  // StrictMode hataya: dev me wo effect 2 baar chalata hai, jisse room me "aaye/gaye/aaye" message aate the
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<Home />} /> {/* home page: room banao / join karo */}
      <Route path="/room/:roomId" element={<Room />} /> {/* room ka page, :roomId link se aata hai */}
    </Routes>
  </BrowserRouter>
);
