// Pictures of stickers made by people in a room. They stay in memory and disappear with the room.

import crypto from "node:crypto";
import { config } from "./config.js";

const { limits } = config;
const UNSENT_MS = 60_000;
let totalBytes = 0; // over all rooms

const SIGNATURES = [
  ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["image/webp", (b) => b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP"],
];

export class StickerStore {
  #items = new Map();
  #bytes = 0;

  /** Returns { id } or { error }. The type is read from the content, never taken from the sender. */
  add(data, owner) {
    for (const [id, item] of this.#items) if (!item.sent && Date.now() - item.time > UNSENT_MS) this.remove(id);
    const type = data?.length ? SIGNATURES.find(([, matches]) => matches(data))?.[0] : null;
    if (!type) return { error: "That is not a valid sticker picture." };
    if (this.#bytes + data.length > limits.maxRoomStickerBytes || totalBytes + data.length > limits.maxTotalStickerBytes) {
      return { error: "There is no space left for new stickers in this meeting." };
    }
    const id = crypto.randomBytes(18).toString("base64url"); // unguessable: the link itself is the permission
    this.#items.set(id, { data, type, owner, sent: false, time: Date.now() });
    this.#bytes += data.length;
    totalBytes += data.length;
    return { id };
  }

  get(id) {
    return this.#items.get(id);
  }

  /** Marks a sticker as sent. Only the person who uploaded it can send it, once. */
  send(id, owner) {
    const item = this.#items.get(id);
    if (!item || item.owner !== owner || item.sent) return null;
    item.sent = true;
    return id;
  }

  remove(id) {
    const item = this.#items.get(id);
    if (!item) return;
    this.#items.delete(id);
    this.#bytes -= item.data.length;
    totalBytes -= item.data.length;
  }

  clear() {
    for (const id of [...this.#items.keys()]) this.remove(id);
  }
}
