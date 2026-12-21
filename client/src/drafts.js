// The copy of a room's code files that the host's browser keeps.
import { isLanguage, mainName } from "./project";
import { storage } from "./socket";

const PREFIX = "lcr-draft-";
const KEEP_DAYS = 30;

export function saveDraft(roomId, draft) {
  storage.set(PREFIX + roomId, JSON.stringify({ ...draft, savedAt: Date.now() }));
}

export function readDraft(roomId) {
  try {
    return JSON.parse(storage.get(PREFIX + roomId)) || {};
  } catch {
    return {};
  }
}

export const removeDraft = (roomId) => storage.remove(PREFIX + roomId);

export const draftFiles = ({ code, language, files = [] }) => [{ name: mainName(language), code }, ...files];

/** Saved meetings, newest first. Copies older than 30 days are deleted. */
export function savedMeetings() {
  const list = [];
  for (const key of storage.keys(PREFIX)) {
    const roomId = key.slice(PREFIX.length);
    const draft = readDraft(roomId);
    if (typeof draft.code !== "string" || !isLanguage(draft.language) || Date.now() - draft.savedAt > KEEP_DAYS * 86_400_000) storage.remove(key);
    else list.push({ roomId, ...draft });
  }
  return list.sort((a, b) => b.savedAt - a.savedAt);
}
