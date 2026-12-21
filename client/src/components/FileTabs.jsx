// The files of the room, as tabs above the editor.
import { useRef, useState } from "react";
import { MAIN, mainLanguage, MAX_FILE_CHARS, nameProblem } from "../project";
import Icon from "./Icon.jsx";

export default function FileTabs({ files, activeId, canEdit, onSelect, onAdd, onOpenMain, onRename, onRemove, onDownload, onError }) {
  const [editing, setEditing] = useState(null); // "new" or the id of the file being renamed
  const [name, setName] = useState("");
  const pickerRef = useRef(null);

  function submit(e) {
    e.preventDefault();
    const next = name.trim();
    const problem = nameProblem(next, files.filter((f) => f.id !== editing).map((f) => f.name));
    if (problem) return onError(problem);
    if (editing === "new") onAdd(next, "");
    else onRename(editing, next);
    setEditing(null);
  }

  async function open(e) {
    const picked = [...e.target.files];
    e.target.value = "";
    const names = files.map((f) => f.name);
    for (const file of picked) {
      const language = mainLanguage(file.name); // main.py and the like go into the main file
      const problem = (!language && nameProblem(file.name, names)) || (file.size > MAX_FILE_CHARS * 3 ? `${file.name} is too large.` : null);
      const text = problem ? "" : (await file.text()).replace(/\r\n/g, "\n");
      const error = problem || (text.includes("\0") ? `${file.name} is not a text file.` : text.length > MAX_FILE_CHARS ? `${file.name} is too large.` : null);
      if (error) return onError(error);
      if (language) {
        onOpenMain(language, text);
        continue;
      }
      if (!onAdd(file.name, text)) return;
      names.push(file.name);
    }
  }

  const form = (label) => (
    <form className="file-name" onSubmit={submit}>
      <input autoFocus aria-label={label} value={name} maxLength={40} placeholder="utils.py" spellCheck={false} autoCapitalize="none" onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={(e) => e.key === "Escape" && setEditing(null)} />
      <button type="submit" aria-label="Save name">
        <Icon name="check" size={15} />
      </button>
      <button type="button" onClick={() => setEditing(null)} aria-label="Cancel">
        <Icon name="close" size={15} />
      </button>
    </form>
  );

  return (
    <nav className="files" aria-label="Files">
      {files.map((file) =>
        editing === file.id ? (
          <span key={file.id}>{form("File name")}</span>
        ) : (
          <span key={file.id} className={file.id === activeId ? "file active" : "file"}>
            <button className="file-open" aria-current={file.id === activeId ? "true" : undefined} onClick={() => onSelect(file.id)}>
              {file.name}
            </button>
            {canEdit && file.id === activeId && file.id !== MAIN && (
              <>
                <button
                  className="file-tool"
                  aria-label={`Rename ${file.name}`}
                  title="Rename"
                  onClick={() => {
                    setName(file.name);
                    setEditing(file.id);
                  }}
                >
                  <Icon name="pencil" size={14} />
                </button>
                <button className="file-tool" aria-label={`Delete ${file.name}`} title="Delete" onClick={() => window.confirm(`Delete ${file.name} for everyone?`) && onRemove(file.id)}>
                  <Icon name="close" size={14} />
                </button>
              </>
            )}
          </span>
        ),
      )}
      {editing === "new" && form("New file name")}
      <span className="file-actions">
        {canEdit && (
          <>
            <button
              className="icon-btn"
              aria-label="New file"
              title="New file"
              onClick={() => {
                setName("");
                setEditing("new");
              }}
            >
              <Icon name="plus" />
            </button>
            <button className="icon-btn" aria-label="Open files from your computer" title="Open files from your computer" onClick={() => pickerRef.current.click()}>
              <Icon name="folder" />
            </button>
            <input ref={pickerRef} type="file" multiple hidden onChange={open} />
          </>
        )}
        <button className="icon-btn" aria-label="Download files" title="Download files" onClick={onDownload}>
          <Icon name="download" />
        </button>
      </span>
    </nav>
  );
}
