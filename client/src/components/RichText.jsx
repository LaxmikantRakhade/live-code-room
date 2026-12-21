// Chat formatting: links, ```code blocks```, `code`, *bold*, _italic_ and ~strikethrough~.
// Builds React elements only, never HTML strings, so messages cannot inject markup.

const edge = String.raw`(?<![\p{L}\p{N}_])`;
const TOKEN = new RegExp(
  [
    "```(?<block>[\\s\\S]+?)```",
    "`(?<code>[^`\\n]+)`",
    String.raw`(?<link>https?:\/\/[^\s<>"]*[^\s<>"'.,;:!?)\]*_~])`,
    String.raw`${edge}\*(?<bold>[^\s*](?:[^*\n]*[^\s*])?)\*(?![\p{L}\p{N}])`,
    String.raw`${edge}_(?<italic>[^\s_](?:[^_\n]*[^\s_])?)_(?![\p{L}\p{N}])`,
    String.raw`${edge}~(?<strike>[^\s~](?:[^~\n]*[^\s~])?)~(?![\p{L}\p{N}])`,
  ].join("|"),
  "gu",
);

function render(text) {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    last = match.index + match[0].length;
    const key = match.index;
    const { block, code, link, bold, italic, strike } = match.groups;
    if (block) parts.push(<pre key={key}>{block.replace(/^\n|\n$/g, "")}</pre>);
    else if (code) parts.push(<code key={key}>{code}</code>);
    else if (bold) parts.push(<strong key={key}>{render(bold)}</strong>);
    else if (italic) parts.push(<em key={key}>{render(italic)}</em>);
    else if (strike) parts.push(<s key={key}>{render(strike)}</s>);
    else
      parts.push(
        <a key={key} href={link} target="_blank" rel="noopener noreferrer nofollow">
          {link}
        </a>,
      );
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export default function RichText({ text }) {
  return <div className="text">{render(text)}</div>;
}
