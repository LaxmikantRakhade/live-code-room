// Shared code (Yjs) + cursors (awareness), socket.io ke upar
// Yjs = CRDT: har badlaav chhota "update" hai; do log ek saath type karein to dono ke changes jud jaate hain, koi mitta nahi
import * as Y from "yjs";
import { Awareness, encodeAwarenessUpdate, applyAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";

export function createCollab(socket, initialState) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(initialState), "remote"); // server ka abhi ka code
  const ytext = doc.getText("code"); // editor ka text
  const awareness = new Awareness(doc); // kaun kahan type kar raha (cursor)

  const onLocalUpdate = (update, origin) => { // maine type kiya -> server ko bhejo
    if (origin !== "remote") socket.emit("y-update", update);
  };
  const onRemoteUpdate = (update) => Y.applyUpdate(doc, new Uint8Array(update), "remote"); // dusre ne type kiya
  const onLocalAwareness = ({ added, updated, removed }, origin) => { // mera cursor hila -> bhejo
    if (origin === "local") socket.emit("awareness", encodeAwarenessUpdate(awareness, [...added, ...updated, ...removed]));
  };
  const onRemoteAwareness = (update) => applyAwarenessUpdate(awareness, new Uint8Array(update), "remote"); // dusre ka cursor

  doc.on("update", onLocalUpdate);
  awareness.on("update", onLocalAwareness);
  socket.on("y-update", onRemoteUpdate);
  socket.on("awareness", onRemoteAwareness);

  return {
    doc, ytext, awareness,
    replaceAll(text) { // poora code badlo (template ke liye)
      doc.transact(() => { ytext.delete(0, ytext.length); ytext.insert(0, text); });
    },
    removeGone(userIds) { // jo room se chale gaye unke cursor hatao
      const gone = [...awareness.getStates()].filter(([cid, st]) => cid !== doc.clientID && st.user && !userIds.has(st.user.id)).map(([cid]) => cid);
      if (gone.length) removeAwarenessStates(awareness, gone, "remote");
    },
    destroy() { // sab band
      socket.off("y-update", onRemoteUpdate);
      socket.off("awareness", onRemoteAwareness);
      awareness.destroy();
      doc.destroy();
    },
  };
}
