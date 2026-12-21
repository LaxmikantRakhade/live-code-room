// Small line icons, drawn on a 24 x 24 grid and coloured by the surrounding text.
const PATHS = {
  chat: "M4 5h16v11H9l-5 4z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  chevronDown: "M6 9l6 6 6-6",
  chevronRight: "M9 6l6 6-6 6",
  clock: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.5V12l3 2",
  close: "M6 6l12 12M18 6L6 18",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  download: "M12 4v11M7 11l5 5 5-5M5 20h14",
  exit: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9",
  folder: "M3 6h6l2 2h10v11H3z",
  gear: "M12 9a3 3 0 100 6 3 3 0 000-6zM19 12l2 1.2-2 3.5-2.2-.9-1.7 1L14.700 19h-4l-.4-2.200-1.700-1-2.200.9-2-3.500L6 12 4.400 10.800l2-3.500 2.200.9 1.700-1L10.700 5h4l.4 2.200 1.700 1 2.200-.9 2 3.500z",
  image: "M4 5h16v14H4zM8.500 11a1.500 1.500 0 100-3 1.500 1.500 0 000 3M4 17l5-4 3 2 4-4 4 4",
  link: "M10 14a4 4 0 005.700 0l3-3A4 4 0 0013 5.300l-1 1M14 10a4 4 0 00-5.700 0l-3 3A4 4 0 0011 18.700l1-1",
  mic: "M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4",
  micOff: "M9 6a3 3 0 016 0v5M9 9v2a3 3 0 004.500 2.600M6 11a6 6 0 009.500 4.900M12 17v4M4 4l16 16",
  moon: "M20 14.500A8.500 8.500 0 019.500 4 8.500 8.500 0 1020 14.500z",
  note: "M6 3h9l4 4v14H6zM9 10h7M9 14h7M9 18h4",
  pause: "M8 5v14M16 5v14",
  pencil: "M4 20l1-4L16 5l3 3L8 19z",
  phone: "M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A15 15 0 014 5a1 1 0 011-1z",
  play: "M7 4.500v15l12-7.500z",
  plus: "M12 5v14M5 12h14",
  poll: "M6 20v-8M12 20V4M18 20v-5",
  reset: "M4 12a8 8 0 108-8 8 8 0 00-6 2.700L4 9M4 4v5h5",
  sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600L19 19M19 5l-1.400 1.400M6.400 17.600L5 19",
  trash: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13",
  speaker: "M4 9.500v5h3.500L12 19V5L7.500 9.500zM15.500 9a4 4 0 010 6M18 6.500a8 8 0 010 11",
};

export default function Icon({ name, size = 18 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
