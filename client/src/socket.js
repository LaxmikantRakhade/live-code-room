// Poore app me ek hi socket connection use hoga, isliye alag file me banaya
import { io } from "socket.io-client"; // server se real-time connect karne ke liye

// hamesha usi website se connect (dev me Vite proxy 3001 pe bhejta hai, production me server khud)
export const socket = io({ transports: ["websocket", "polling"] }); // pehle websocket try, na chale to polling

// browser ki pehchaan: refresh ke baad bhi wahi rahe, taaki host ya permission na khoye
function makeKey() {
  try {
    let k = localStorage.getItem("lcr-key");
    if (!k) { k = crypto.randomUUID(); localStorage.setItem("lcr-key", k); }
    return k;
  } catch { return crypto.randomUUID(); } // storage band ho to har baar naya
}
export const clientKey = makeKey();

// tab ki pehchaan: refresh pe wahi rehti (sessionStorage), naya tab = nayi. Refresh pe purana connection hatane ke liye
function makeTabId() {
  try {
    let t = sessionStorage.getItem("lcr-tab");
    if (!t) { t = crypto.randomUUID(); sessionStorage.setItem("lcr-tab", t); }
    return t;
  } catch { return crypto.randomUUID(); }
}
export const tabId = makeTabId();
