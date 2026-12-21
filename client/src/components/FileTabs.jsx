// The files of the meeting, as tabs above the editor. Files can also be dropped onto the page.
import { useEffect, useRef, useState } from "react";
import { MAIN, mainLanguage, MAX_FILE_CHARS, nameProblem } from "../project";
import Icon from "./Icon.jsx";

/** The first free name of the form file2.py. */
function freeName(files) {
  const extension = files[0].name.split(".").at(-1);
  const taken = new Set(files.map((f) => f.name.toLowerCase()));
  let n = 2;
  while (taken.has(`file${n}.${extension}`)) n++;
  return `file${n}.${extension}`;
}

export default function FileTabs({ files, activeId, canEdit, onSelect, onAdd, onOpenMain, onRename, onRemove, onDownload, onError }) {
  const [editing, setEditing] = useState(null); // "new" or the id of the file being renamed
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const [dropping, setDropping] = useState(false);
  const pickerRef = useRef(null);

  function startNaming(id, value) {
    setName(value);
    setProblem("");
    setEditing(id);
  }

  function submit(e) {
    e.preventDefault();
    let next = name.trim().replace(/\s+/g, "_");
    if (!next) return setEditing(null);
    if (!next.includes(".")) next += `.${files[0].name.split(".").at(-1)}`; // the usual extension
    const isMain = mainLanguage(next);
    if (isMain && editing !== "new") return setProblem(`${next} is the name of the main file.`);
    const wrong = !isMain && nameProblem(next, files.filter((f) => f.id !== editing).map((f) => f.name));
    if (wrong) return setProblem(wrong);
    if (isMain) {
      if (next.toLowerCase() === files[0].name.toLowerCase()) onSelect(MAIN);
      else onOpenMain(isMain);
    } else if (editing === "new") onAdd(next, "");
    else onRename(editing, next);
    setEditing(null);
  }

  async function open(picked) {
    const names = files.map((f) => f.name);
    for (const file of picked) {
      const fileName = file.name.replace(/\s+/g, "_");
      const language = mainLanguage(fileName); // main.py and the like go into the main file
      const wrong = (!language && nameProblem(fileName, names)) || (file.size > MAX_FILE_CHARS * 3 ? `${fileName} is too large.` : null);
      const text = wrong ? "" : (await file.text()).replace(/\r\n/g, "\n");
      const error = wrong || (text.includes("\0") ? `${fileName} is not a text file.` : text.length > MAX_FILE_CHARS ? `${fileName} is too large.` : null);
      if (error) return onError(error);
      if (language) {
        onOpenMain(language, text);
        continue;
      }
      if (!onAdd(fileName, text)) return;
      names.push(fileName);
    }
  }
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });

  useEffect(() => {
    if (!canEdit) return;
    let timeout;
    const hasFiles = (e) => e.dataTransfer?.types.includes("Files");
    const onDragOver = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDropping(true);
      clearTimeout(timeout);
      timeout = setTimeout(() => setDropping(false), 300); // the event repeats while files are held over the page
    };
    const onDrop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDropping(false);
      openRef.current([...e.dataTransfer.files]);
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [canEdit]);

  const form = (label) => (
    <form className="file-name" onSubmit={submit}>
      <input
        autoFocus
        aria-label={label}
        aria-invalid={!!problem}
        value={name}
        maxLength={40}
        spellCheck={false}
        autoCapitalize="none"
        onChange={(e) => {
          setName(e.target.value);
          setProblem("");
        }}
        onFocus={(e) => e.target.setSelectionRange(0, Math.max(0, e.target.value.lastIndexOf(".")))}
        onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
      />
      <button type="submit" className="primary">
        {editing === "new" ? "Create" : "Save"}
      </button>
      <button type="button" onClick={() => setEditing(null)} aria-label="Cancel">
        <Icon name="close" size={15} />
      </button>
      {problem && (
        <span className="error" role="alert">
          {problem}
        </span>
      )}
    </form>
  );

  return (
    <nav className="files" aria-label="Files">
      {dropping && <div className="drop-zone">Drop files to open them</div>}
      {files.map((file) =>
        editing === file.id ? (
          <span key={file.id}>{form("File name")}</span>
        ) : (
          <span key={file.id} className={file.id === activeId ? "file active" : "file"}>
            <button
              className="file-open"
              aria-current={file.id === activeId ? "true" : undefined}
              onClick={() => onSelect(file.id)}
              onDoubleClick={() => canEdit && file.id !== MAIN && startNaming(file.id, file.name)}
            >
              {file.name}
            </button>
            {canEdit && file.id === activeId && file.id !== MAIN && (
              <>
                <button className="file-tool" aria-label={`Rename ${file.name}`} title="Rename" onClick={() => startNaming(file.id, file.name)}>
                  <Icon name="pencil" size={14} />
                </button>
                <button className="file-tool" aria-label={`Delete ${file.name}`} title="Delete" onClick={() => window.confirm(`Delete ${file.name} for everyone?`) && onRemove(file.id)}>
                  <Icon name="trash" size={14} />
                </button>
              </>
            )}
          </span>
        ),
      )}
      {editing === "new" && form("New file name")}
      {canEdit && editing !== "new" && (
        <button className="new-file" onClick={() => startNaming("new", freeName(files))}>
          <Icon name="plus" size={16} />
          New file
        </button>
      )}
      <span className="file-actions">
        {canEdit && (
          <>
            <button onClick={() => pickerRef.current.click()} aria-label="Open files" title="Open files from this device">
              <Icon name="folder" size={16} />
              <span className="wide-only">Open</span>
            </button>
            <input
              ref={pickerRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                open([...e.target.files]);
                e.target.value = "";
              }}
            />
          </>
        )}
        <button onClick={onDownload} aria-label="Download files" title={files.length > 1 ? "Download all files" : `Download ${files[0].name}`}>
          <Icon name="download" size={16} />
          <span className="wide-only">Download</span>
        </button>
      </span>
    </nav>
  );
}
