// Chat rules: sending, replying, reacting, editing and deleting.

import crypto from "node:crypto";
import { config } from "./config.js";

const { limits } = config;
const QUOTE_CHARS = 120;
const MAX_POLL_OPTIONS = 8;
export const EDIT_WINDOW_MS = 15 * 60 * 1000;

const cleanText = (value) => (typeof value === "string" ? value.replace(/\r\n/g, "\n").slice(0, limits.maxChatChars).trim() : "");
const isStickerId = (value) => typeof value === "string" && /^[a-z0-9-]{1,30}$/.test(value);
const isEmoji = (value) => typeof value === "string" && value.length <= 32 && /^\p{RGI_Emoji}$/v.test(value);

/** Returns the poll, or null when it is not valid. */
function cleanPoll({ options, multiple }) {
  if (!Array.isArray(options)) return null;
  const texts = [...new Set(options.slice(0, MAX_POLL_OPTIONS).map((o) => cleanText(o).replace(/\s+/g, " ").slice(0, 100)).filter(Boolean))];
  if (texts.length < 2) return null;
  return { options: texts.map((text) => ({ text, votes: {} })), multiple: multiple === true, closed: false };
}

export class ChatLog {
  messages = [];
  #lastSeq = 0;
  #onDrop;

  /** `onDrop(message)` is called when an old message leaves the history or is deleted. */
  constructor(onDrop = () => {}) {
    this.#onDrop = onDrop;
  }

  /** `seq` increases by one per message, so "read up to here" is a single number. */
  #push(fields) {
    const message = { id: crypto.randomUUID(), seq: ++this.#lastSeq, time: Date.now(), ...fields };
    this.messages.push(message);
    if (this.messages.length > limits.chatHistory) this.#onDrop(this.messages.shift());
    return message;
  }

  /** A user message that still exists, or undefined. */
  #find(id) {
    return this.messages.find((m) => m.id === id && !m.system && !m.deleted);
  }

  addSystem(text) {
    return this.#push({ system: true, text });
  }

  /**
   * Accepts plain text or { text, replyTo, sticker, poll }; `image` is the id of an uploaded sticker.
   * The text is the caption of a sticker or the question of a poll. Returns null when there is nothing to send.
   */
  send(user, data, image = null) {
    const text = cleanText(typeof data === "string" ? data : data?.text);
    const poll = data?.poll ? cleanPoll(data.poll) : undefined;
    if ((!text && !image) || poll === null) return null;
    const original = this.#find(data?.replyTo);
    const replyTo = original ? { id: original.id, name: original.name, text: (original.text || "Sticker").slice(0, QUOTE_CHARS) } : null;
    const sticker = isStickerId(data?.sticker) ? data.sticker : undefined;
    return this.#push({ from: user.uid, name: user.name, color: user.color, role: user.role, text, sticker, image: image || undefined, poll, replyTo, reactions: {} });
  }

  /** One reaction per person: the same emoji again removes it, another one replaces it. */
  react(user, { id, emoji }) {
    const message = this.#find(id);
    if (!message || !isEmoji(emoji)) return null;
    if (message.reactions[user.uid]?.emoji === emoji) delete message.reactions[user.uid];
    else message.reactions[user.uid] = { emoji, name: user.name };
    return message;
  }

  /** Votes for an option, or takes the vote back. Without `multiple`, a new vote replaces the old one. */
  vote(user, { id, option }) {
    const message = this.#find(id);
    const poll = message?.poll;
    if (!poll || poll.closed || !Number.isInteger(option) || !poll.options[option]) return null;
    const chosen = poll.options[option].votes;
    const had = user.uid in chosen;
    if (!poll.multiple) for (const o of poll.options) delete o.votes[user.uid];
    if (had) delete chosen[user.uid];
    else chosen[user.uid] = user.name;
    return message;
  }

  closePoll(user, { id }, { isHost }) {
    const message = this.#find(id);
    if (!message?.poll || message.poll.closed || (message.from !== user.uid && !isHost)) return null;
    message.poll.closed = true;
    return message;
  }

  /** Returns every changed message (replies quote the original), or an empty list if not allowed. */
  edit(user, { id, text }) {
    const message = this.#find(id);
    const next = cleanText(text);
    if (!message || message.sticker || message.image || message.poll || !next || message.from !== user.uid || Date.now() - message.time > EDIT_WINDOW_MS) return [];
    if (next === message.text) return [];
    message.text = next;
    message.edited = true;
    return [message, ...this.#updateQuotes(id, next.slice(0, QUOTE_CHARS))];
  }

  /** People can delete their own messages; the host can delete any message. */
  remove(user, { id }, { isHost }) {
    const message = this.#find(id);
    if (!message || (message.from !== user.uid && !isHost)) return [];
    this.#onDrop(message);
    Object.assign(message, { deleted: true, text: "", sticker: undefined, image: undefined, poll: undefined, replyTo: null, reactions: {}, edited: false });
    return [message, ...this.#updateQuotes(id, "Deleted message")];
  }

  #updateQuotes(id, text) {
    const replies = this.messages.filter((m) => m.replyTo?.id === id);
    for (const reply of replies) reply.replyTo = { ...reply.replyTo, text };
    return replies;
  }

  /** Clamps a client-supplied read position to what actually exists. */
  readPosition(seq, current) {
    return Number.isInteger(seq) ? Math.max(current, Math.min(seq, this.#lastSeq)) : current;
  }
}
