// Small in-memory rate limiters. Enough for a single instance; use Redis for a multi-instance deployment.

/**
 * Token bucket: allows short bursts of `burst` actions, refilling at `perSecond`.
 * Returns a function that answers "is this action allowed right now?".
 */
export function tokenBucket({ burst, perSecond }) {
  let tokens = burst;
  let last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(burst, tokens + ((now - last) / 1000) * perSecond);
    last = now;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

/** Per-socket limits for each event type. */
export const SOCKET_LIMITS = {
  "create-room": { burst: 3, perSecond: 0.1 },
  "join-room": { burst: 5, perSecond: 0.5 },
  "y-update": { burst: 300, perSecond: 100 },
  awareness: { burst: 60, perSecond: 30 },
  chat: { burst: 5, perSecond: 1 },
  "chat-react": { burst: 10, perSecond: 2 },
  "chat-edit": { burst: 5, perSecond: 1 },
  "poll-vote": { burst: 10, perSecond: 2 },
  "poll-close": { burst: 5, perSecond: 0.5 },
  upload: { burst: 6, perSecond: 0.3 },
  "chat-delete": { burst: 5, perSecond: 1 },
  "chat-read": { burst: 20, perSecond: 5 },
  typing: { burst: 3, perSecond: 1 },
  question: { burst: 5, perSecond: 0.5 },
  "language-change": { burst: 5, perSecond: 1 },
  run: { burst: 5, perSecond: 0.5 },
  extend: { burst: 5, perSecond: 0.5 },
  "end-meeting": { burst: 3, perSecond: 0.2 },
  signal: { burst: 200, perSecond: 50 },
  "call-join": { burst: 5, perSecond: 0.5 },
  "call-leave": { burst: 5, perSecond: 0.5 },
  "call-mute": { burst: 10, perSecond: 2 },
  settings: { burst: 10, perSecond: 2 },
  schedule: { burst: 5, perSecond: 0.5 },
  "set-role": { burst: 20, perSecond: 4 },
  kick: { burst: 10, perSecond: 1 },
  default: { burst: 20, perSecond: 5 },
};

/** Creates the limiter set for one socket: `allow(event)` returns false when the event should be dropped. */
export function socketLimiter() {
  const buckets = new Map();
  return (event) => {
    let bucket = buckets.get(event);
    if (!bucket) {
      bucket = tokenBucket(SOCKET_LIMITS[event] || SOCKET_LIMITS.default);
      buckets.set(event, bucket);
    }
    return bucket();
  };
}

/** Counts how many things (connections, room creations) each key (IP) holds or did within a window. */
export class KeyedCounter {
  #counts = new Map();

  get(key) {
    return this.#counts.get(key) || 0;
  }

  increment(key) {
    this.#counts.set(key, this.get(key) + 1);
  }

  decrement(key) {
    const next = this.get(key) - 1;
    if (next > 0) this.#counts.set(key, next);
    else this.#counts.delete(key);
  }

  clear() {
    this.#counts.clear();
  }
}
