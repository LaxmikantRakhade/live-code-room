// Meeting lengths, times and the invite link.
import { useEffect, useState } from "react";

export const LENGTHS = [
  [30, "30 min"],
  [60, "1 hour"],
  [90, "1.5 hours"],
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

const STEP_MINUTES = 15;

/** Midnight of today and the next days, as long as a meeting can still be scheduled then. */
export function startDays() {
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i).getTime());
  return days.filter((day) => startTimes(day).length);
}

/** All quarters of an hour of a day that are still ahead. */
export function startTimes(day) {
  const d = new Date(day);
  const times = Array.from({ length: (24 * 60) / STEP_MINUTES }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, i * STEP_MINUTES).getTime());
  return times.filter((time) => time > Date.now() + 60_000);
}

export const dayOf = (ms) => new Date(ms).setHours(0, 0, 0, 0);

export function formatDay(day) {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (day === dayOf(Date.now())) return "Today";
  if (day === dayOf(tomorrow)) return "Tomorrow";
  return new Date(day).toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });
}

/** The next time that leaves a few minutes to invite people. */
export function suggestedStart() {
  const times = startDays().slice(0, 2).flatMap(startTimes);
  return times.find((time) => time > Date.now() + 10 * 60_000);
}

/** The planned time is part of the link, so guests see it even while the server has no open room. */
export function inviteLink(roomId, plan, minutes) {
  const link = `${window.location.origin}/room/${roomId}`;
  return plan ? `${link}?at=${plan.at}&len=${minutes}` : link;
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
