// Meeting lengths, times and the invite link.
import { useEffect, useState } from "react";
import { storage } from "./socket";

export const LENGTHS = [
  [30, "30 minutes"],
  [60, "1 hour"],
  [90, "1 hour 30 minutes"],
  [120, "2 hours"],
];
export const MAX_MINUTES = 120;
const MAX_AHEAD_MS = 7 * 24 * 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, "0");

/** Seconds as mm:ss, h:mm:ss or "2 days 03:15:00". */
export function formatCountdown(seconds) {
  const days = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3600);
  const rest = `${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
  if (days) return `${days} ${days === 1 ? "day" : "days"} ${pad(h)}:${rest}`;
  return h ? `${h}:${rest}` : rest;
}

export const formatDate = (ms) => new Date(ms).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const formatTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Value for a datetime-local input, in the local time zone. */
export function toInputValue(ms) {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
export const earliestStart = () => toInputValue(Date.now());
export const latestStart = () => toInputValue(Date.now() + MAX_AHEAD_MS);

/** The next quarter of an hour that is at least ten minutes away. */
export const suggestedStart = () => Math.ceil((Date.now() + 10 * 60_000) / 900_000) * 900_000;

/** The planned time is part of the link, so guests see it even while the server has no open room. */
export function inviteLink(roomId, plan, minutes) {
  const link = `${window.location.origin}/room/${roomId}`;
  return plan ? `${link}?at=${plan.at}&len=${minutes}` : link;
}

const draftKey = (roomId) => `lcr-draft-${roomId}`;
const DRAFT_DAYS = 8;

/** The host's browser keeps the question and code, so prepared work survives a server restart. */
export function saveDraft(roomId, draft) {
  storage.set(draftKey(roomId), JSON.stringify({ ...draft, savedAt: Date.now() }));
}
export function readDraft(roomId) {
  try {
    return JSON.parse(storage.get(draftKey(roomId))) || {};
  } catch {
    return {};
  }
}
export function removeOldDrafts() {
  for (const key of storage.keys("lcr-draft-")) {
    const { savedAt = 0 } = readDraft(key.slice("lcr-draft-".length));
    if (Date.now() - savedAt > DRAFT_DAYS * 86_400_000) storage.remove(key);
  }
}

/** Reads the planned time from an invite link; null when missing, damaged or over. */
export function planFromLink(search) {
  const params = new URLSearchParams(search);
  const at = Number(params.get("at"));
  const minutes = Number(params.get("len"));
  if (!Number.isSafeInteger(at) || !LENGTHS.some(([m]) => m === minutes)) return null;
  const now = Date.now();
  return at < now + MAX_AHEAD_MS && at + minutes * 60_000 > now ? { at, local: at, minutes } : null;
}

/** Seconds until `target` (epoch ms on this device's clock), updated while it is in the future. */
export function useSecondsUntil(target) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [target]);
  return target ? Math.max(0, Math.ceil((target - now) / 1000)) : 0;
}
