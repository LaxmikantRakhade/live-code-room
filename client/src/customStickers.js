// Stickers the person made, kept in this browser for reuse in any room.
import { storage } from "./socket";

const KEY = "lcr-stickers";
const MAX = 12;

export function myStickers() {
  try {
    const list = JSON.parse(storage.get(KEY));
    return Array.isArray(list) ? list.filter((s) => /^data:image\/(webp|png);base64,/.test(s?.dataUrl)) : [];
  } catch {
    return [];
  }
}

const save = (list) => storage.set(KEY, JSON.stringify(list));
export const rememberSticker = (sticker) => save([sticker, ...myStickers()].slice(0, MAX));
export const forgetSticker = (dataUrl) => save(myStickers().filter((s) => s.dataUrl !== dataUrl));

/** Uploads a sticker; resolves with { id } or { error }. */
export async function uploadSticker(roomId, uploadKey, dataUrl) {
  const bytes = Uint8Array.from(atob(dataUrl.split(",")[1]), (c) => c.charCodeAt(0));
  try {
    const res = await fetch(`/stickers/${roomId}`, { method: "POST", headers: { "x-upload-key": uploadKey, "content-type": "application/octet-stream" }, body: bytes });
    return await res.json();
  } catch {
    return { error: "The sticker could not be sent. Check your connection." };
  }
}
