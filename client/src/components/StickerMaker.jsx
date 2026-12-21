// Makes a sticker from a photo or an emoji, with an optional caption. Everything is drawn in the browser.
import { useEffect, useRef, useState } from "react";
import { rememberSticker } from "../customStickers";
import Icon from "./Icon.jsx";

const SIZE = 256;
const SHAPES = [["rounded", "Rounded"], ["circle", "Circle"], ["square", "Square"]];

function draw(canvas, { image, emoji, caption, zoom, shape }) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.save();
  if (image) {
    ctx.beginPath();
    if (shape === "circle") ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
    else ctx.roundRect(0, 0, SIZE, SIZE, shape === "rounded" ? 44 : 0);
    ctx.clip();
    const scale = Math.max(SIZE / image.width, SIZE / image.height) * zoom;
    ctx.drawImage(image, (SIZE - image.width * scale) / 2, (SIZE - image.height * scale) / 2, image.width * scale, image.height * scale);
  } else {
    ctx.font = `${caption ? 150 : 190}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, SIZE / 2, caption ? 104 : 136);
  }
  ctx.restore();
  if (!caption) return;
  let size = 46;
  do ctx.font = `800 ${size}px system-ui, sans-serif`;
  while (ctx.measureText(caption).width > SIZE - 24 && --size > 14);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(6, size / 4.5);
  ctx.strokeStyle = "#111827";
  ctx.fillStyle = "#fff";
  ctx.strokeText(caption, SIZE / 2, SIZE - 20, SIZE - 16);
  ctx.fillText(caption, SIZE / 2, SIZE - 20, SIZE - 16);
}

export default function StickerMaker({ onSend, onClose }) {
  const [image, setImage] = useState(null);
  const [emoji, setEmoji] = useState("😀");
  const [caption, setCaption] = useState("");
  const [zoom, setZoom] = useState(1);
  const [shape, setShape] = useState("rounded");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const canvasRef = useRef(null);
  const pickerRef = useRef(null);

  useEffect(() => draw(canvasRef.current, { image, emoji, caption: caption.trim(), zoom, shape }), [image, emoji, caption, zoom, shape]);

  async function pick(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      setImage(await createImageBitmap(file));
      setError("");
    } catch {
      setError("This picture cannot be opened. Try a JPG or PNG.");
    }
  }

  async function submit(e) {
    e.preventDefault();
    setSending(true);
    const canvas = canvasRef.current;
    const dataUrl = canvas.toDataURL("image/webp", 0.85); // browsers without WebP support return PNG
    const problem = await onSend({ dataUrl, caption: caption.trim() });
    setSending(false);
    if (problem) return setError(problem);
    rememberSticker({ dataUrl, caption: caption.trim() });
    onClose();
  }

  return (
    <form className="maker" aria-label="Create a sticker" onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <header>
        <b>Create a sticker</b>
        <button type="button" onClick={onClose} aria-label="Close">
          <Icon name="close" size={16} />
        </button>
      </header>
      <canvas ref={canvasRef} width={SIZE} height={SIZE} role="img" aria-label="Sticker preview" />
      <div className="maker-row">
        <button type="button" onClick={() => pickerRef.current.click()}>
          <Icon name="image" size={16} />
          {image ? "Change photo" : "Choose a photo"}
        </button>
        {image && (
          <button type="button" onClick={() => setImage(null)}>
            Use emoji
          </button>
        )}
        <input ref={pickerRef} type="file" accept="image/*" hidden onChange={pick} />
      </div>
      {image ? (
        <>
          <label className="range">
            Zoom
            <input type="range" min="1" max="3" step="0.05" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
          </label>
          <fieldset className="choices">
            <legend className="sr-only">Shape</legend>
            {SHAPES.map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="shape" checked={shape === value} onChange={() => setShape(value)} />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        </>
      ) : (
        <input aria-label="Emoji" placeholder="Emoji" value={emoji} maxLength={16} onChange={(e) => setEmoji(e.target.value)} />
      )}
      <input aria-label="Caption" placeholder="Caption" value={caption} maxLength={24} onChange={(e) => setCaption(e.target.value)} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary" disabled={sending || (!image && !emoji.trim() && !caption.trim())}>
        {sending ? "Sending..." : "Save and send"}
      </button>
    </form>
  );
}
