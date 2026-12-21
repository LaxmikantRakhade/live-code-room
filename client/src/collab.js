// Shared code (Yjs CRDT) and cursor presence (awareness), transported over Socket.IO.
// Every edit becomes a small update; concurrent edits merge deterministically, so nobody's text is lost.
import * as Y from "yjs";
import { MAIN, mainName, nameProblem } from "./project";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";

const REMOTE = "remote";

export function createCollab(socket, initialState) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(initialState), REMOTE);
  const names = doc.getMap("files"); // id -> name of every file besides the main one
  const textOf = (id) => doc.getText(id === MAIN ? "code" : `file:${id}`);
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
    awareness,
    textOf,
    /** All files as { id, name }, the main one first. */
    listFiles(language) {
      const others = [...names].filter(([, name]) => typeof name === "string" && !nameProblem(name)).map(([id, name]) => ({ id, name }));
      return [{ id: MAIN, name: mainName(language) }, ...others.sort((a, b) => a.name.localeCompare(b.name))];
    },
    /** All files with their content. */
    readFiles(language) {
      return this.listFiles(language).map(({ id, name }) => ({ id, name, code: textOf(id).toString() }));
    },
    addFile(name, code) {
      const id = crypto.randomUUID();
      doc.transact(() => {
        names.set(id, name);
        textOf(id).insert(0, code);
      });
      return id;
    },
    renameFile: (id, name) => names.set(id, name),
    removeFile(id) {
      doc.transact(() => {
        names.delete(id);
        textOf(id).delete(0, textOf(id).length);
      });
    },
    /** Calls `listener` when files are added, renamed or removed. Returns a function that stops it. */
    onFiles(listener) {
      names.observe(listener);
      return () => names.unobserve(listener);
    },
    /** Replaces the content of the main file. */
    replaceMain(text) {
      const main = textOf(MAIN);
      doc.transact(() => {
        main.delete(0, main.length);
        main.insert(0, text);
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
