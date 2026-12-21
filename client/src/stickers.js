export const STICKERS = [
  { id: "hello", emoji: "👋", text: "Hello!" },
  { id: "good-luck", emoji: "🤞", text: "Good luck!" },
  { id: "lets-go", emoji: "🚀", text: "Let's go!" },
  { id: "thinking", emoji: "🤔", text: "Let me think" },
  { id: "got-an-idea", emoji: "💡", text: "Got an idea!" },
  { id: "bug-found", emoji: "🐛", text: "Bug found!" },
  { id: "keep-going", emoji: "💪", text: "Keep going!" },
  { id: "oops", emoji: "😅", text: "Oops!" },
  { id: "mind-blown", emoji: "🤯", text: "Mind blown!" },
  { id: "optimal", emoji: "🔥", text: "Optimal!" },
  { id: "tests-pass", emoji: "✅", text: "All tests pass!" },
  { id: "great-job", emoji: "👏", text: "Great job!" },
  { id: "well-done", emoji: "🏆", text: "Well done!" },
  { id: "you-are-in", emoji: "🥳", text: "You're in!" },
  { id: "break", emoji: "☕", text: "Coffee break" },
  { id: "times-up", emoji: "⏰", text: "Time's up!" },
  { id: "thank-you", emoji: "🙏", text: "Thank you!" },
  { id: "super", emoji: "😎", text: "Super!" },
];

export const findSticker = (id) => STICKERS.find((s) => s.id === id);
