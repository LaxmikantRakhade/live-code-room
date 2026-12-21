// Meetings this browser hosted, with the code files it kept.
import { useState } from "react";
import { draftFiles, removeDraft, savedMeetings } from "../drafts";
import { formatDate } from "../meeting";
import { downloadFiles } from "../project";
import Icon from "./Icon.jsx";

export default function SavedFiles() {
  const [meetings, setMeetings] = useState(savedMeetings);
  if (!meetings.length) return null;

  function remove({ roomId }) {
    if (!window.confirm("Delete the saved files of this meeting from this browser?")) return;
    removeDraft(roomId);
    setMeetings(savedMeetings());
  }

  return (
    <section className="card saved" aria-labelledby="saved-title">
      <h2 id="saved-title">Saved files</h2>
      <ul>
        {meetings.map((meeting) => {
          const files = draftFiles(meeting);
          const label = meeting.title || meeting.roomId;
          return (
            <li key={meeting.roomId}>
              <div>
                <b>{label}</b>
                <small>
                  {formatDate(meeting.savedAt)} · {files.map((f) => f.name).join(", ")}
                </small>
              </div>
              <button className="icon-btn" aria-label={`Download the files of ${label}`} title="Download" onClick={() => downloadFiles(files, label)}>
                <Icon name="download" />
              </button>
              <button className="icon-btn" aria-label={`Delete the files of ${label}`} title="Delete" onClick={() => remove(meeting)}>
                <Icon name="trash" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
