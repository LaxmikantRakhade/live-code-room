// Shared code (Yjs CRDT) and cursor presence (awareness), transported over Socket.IO.
// Every edit becomes a small update; concurrent edits merge deterministically, so nobody's text is lost.
import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";

const REMOTE = "remote";

export function createCollab(socket, initialState) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(initialState), REMOTE);
  const ytext = doc.getText("code");
  const awareness = new Awareness(doc);

  const onLocalUpdate = (update, origin) => {
    if (origin !== REMOTE) socket.emit("y-update", update);
  };
  const onRemoteUpdate = (update) => Y.applyUpdate(doc, new Uint8Array(update), REMOTE);
  const onLocalAwareness = ({ added, updated, removed }, origin) => {
    if (origin === "local") socket.emit("awareness", encodeAwarenessUpdate(awareness, [...added, ...updated, ...removed]));
  };
  const onRemoteAwareness = (update) => {
    try {
      applyAwarenessUpdate(awareness, new Uint8Array(update), REMOTE);
    } catch {
      /* ignore malformed presence updates */
    }
  };

  doc.on("update", onLocalUpdate);
  awareness.on("update", onLocalAwareness);
  socket.on("y-update", onRemoteUpdate);
  socket.on("awareness", onRemoteAwareness);

  return {
    doc,
    ytext,
    awareness,
    /** Replaces the whole document (used when loading a language template). */
    replaceAll(text) {
      doc.transact(() => {
        ytext.delete(0, ytext.length);
        ytext.insert(0, text);
      });
    },
    /** Removes cursors of people who left the room. */
    removeGone(userIds) {
      const gone = [...awareness.getStates()]
        .filter(([clientId, state]) => clientId !== doc.clientID && !userIds.has(state.user?.id))
        .map(([clientId]) => clientId);
      if (gone.length) removeAwarenessStates(awareness, gone, REMOTE);
    },
    destroy() {
      socket.off("y-update", onRemoteUpdate);
      socket.off("awareness", onRemoteAwareness);
      awareness.destroy();
      doc.destroy();
    },
  };
}
