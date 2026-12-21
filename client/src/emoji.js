// Emoji for the chat picker, with search keywords.
import { storage } from "./socket";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

const parse = (text) =>
  text
    .trim()
    .split("\n")
    .map((line) => {
      const [emoji, ...words] = line.trim().split(" ");
      return { emoji, words: words.join(" ") };
    });

export const EMOJI_GROUPS = [
  {
    name: "Smileys",
    items: parse(`😀 grin happy smile
😃 smile happy
😄 laugh happy smile
😁 beam grin
😆 laugh haha
😅 sweat relief laugh
😂 joy tears laugh lol
🤣 rofl laugh
🙂 slight smile
🙃 upside down silly
😉 wink
😊 blush smile
😇 angel innocent
🥰 love hearts
😍 heart eyes love
😘 kiss
😋 yum tasty
😜 wink tongue silly
🤪 zany crazy
🤗 hug
🤭 giggle oops
🤫 quiet shush
🤔 think hmm
🫡 salute yes sir
🤨 doubt eyebrow
😐 neutral
😑 expressionless
😏 smirk
🙄 eye roll
😬 grimace awkward
😌 relieved calm
😴 sleep tired
🤓 nerd study
😎 cool sunglasses
🥳 party celebrate
😕 confused
🙁 sad frown
😮 wow surprised
😳 flushed embarrassed
🥺 please pleading
😢 cry sad
😭 sob cry
😤 frustrated huff
😡 angry mad
🤯 mind blown shock
😱 scream scared
😰 anxious sweat
😓 tired sweat
🤦 facepalm
🤷 shrug dunno
🤒 sick ill
💀 dead skull
🤖 robot bot`),
  },
  {
    name: "Gestures",
    items: parse(`👍 thumbs up yes good ok
👎 thumbs down no bad
👌 ok perfect
✌️ peace victory
🤞 fingers crossed luck
🤝 handshake deal
👏 clap well done
🙌 hooray celebrate
🙏 thanks please pray namaste
💪 strong muscle
👋 hello bye wave
✋ stop high five hand
🤙 call me
👈 left point
👉 right point
👆 up point
👇 down point
☝️ one point
✍️ write
👀 eyes look see
🧠 brain smart
🫶 heart hands love`),
  },
  {
    name: "Hearts and celebration",
    items: parse(`❤️ red heart love
🧡 orange heart
💛 yellow heart
💚 green heart
💙 blue heart
💜 purple heart
🖤 black heart
💔 broken heart
💯 hundred perfect
🔥 fire hot lit
✨ sparkles shine
⭐ star
🌟 glowing star
🎉 party celebrate congrats
🎊 confetti congrats
🏆 trophy win
🥇 gold first medal
🎯 target exact
🎁 gift
🎂 cake birthday
💥 boom crash
💤 sleep`),
  },
  {
    name: "Work and code",
    items: parse(`💻 laptop code computer
⌨️ keyboard type
🖥️ desktop computer
📱 phone mobile
🐛 bug
🔧 fix wrench
🛠️ tools build
⚙️ settings gear
🚀 rocket ship deploy fast
💡 idea bulb
📝 note write
📌 pin
📎 attachment clip
🔗 link
📚 books study
📈 graph up growth
📉 graph down
🔍 search find
🔒 lock secure
🔑 key
⏰ alarm time clock
⏳ wait hourglass
📅 calendar date
📞 call phone
🎤 mic
🎧 headphones
✅ done yes check correct
❌ no wrong cross
⚠️ warning
❓ question
❗ important exclamation
➕ plus add
♻️ recycle refactor`),
  },
  {
    name: "Food and nature",
    items: parse(`☕ coffee tea chai
🍕 pizza
🍔 burger
🍟 fries
🍿 popcorn
🍫 chocolate
🍎 apple
🍌 banana
🥤 drink
🍛 curry rice food
🐶 dog
🐱 cat
🐼 panda
🐍 python snake
🦁 lion
🐢 turtle slow
🌹 rose flower
🌸 blossom flower
🌳 tree
☀️ sun sunny
🌙 moon night
🌈 rainbow
🌧️ rain
❄️ snow cold
🌍 earth world`),
  },
];

const RECENT_KEY = "lcr-recent-emoji";
const known = new Set(EMOJI_GROUPS.flatMap((g) => g.items.map((i) => i.emoji)));

export const recentEmoji = () =>
  storage
    .get(RECENT_KEY)
    .split(" ")
    .filter((e) => known.has(e));

export const rememberEmoji = (emoji) => storage.set(RECENT_KEY, [emoji, ...recentEmoji().filter((e) => e !== emoji)].slice(0, 16).join(" "));

/** True for messages that are only one to three emoji, which are shown larger. */
export const isOnlyEmoji = (text) => /^(?:\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier}|\u200d\p{Extended_Pictographic})*\s*){1,3}$/u.test(text);

const ANIMATED = new Set(
  "1f308 1f30d 1f31f 1f327 1f338 1f339 1f34e 1f354 1f355 1f37f 1f381 1f382 1f389 1f38a 1f3af 1f3c6 1f40d 1f41b 1f422 1f431 1f43c 1f440 1f446 1f447 1f448 1f449 1f44b 1f44c 1f44d 1f44e 1f44f 1f480 1f494 1f499 1f49a 1f49b 1f49c 1f4a1 1f4a5 1f4aa 1f4af 1f4bb 1f4c8 1f4c9 1f4da 1f512 1f525 1f5a4 1f600 1f601 1f602 1f603 1f604 1f605 1f606 1f607 1f609 1f60a 1f60b 1f60c 1f60d 1f60e 1f60f 1f610 1f611 1f613 1f615 1f618 1f61c 1f621 1f622 1f624 1f62c 1f62d 1f62e 1f630 1f631 1f633 1f634 1f641 1f642 1f643 1f644 1f64c 1f64f 1f680 1f6e0 1f912 1f913 1f914 1f916 1f917 1f919 1f91d 1f91e 1f923 1f928 1f92a 1f92b 1f92d 1f92f 1f947 1f970 1f973 1f97a 1f981 1f9e0 1f9e1 1fae1 1faf6 23f0 23f3 2615 261d 2699 26a0 2705 270b 270c 270d 2728 2744 274c 2753 2757 2764 2795 2b50".split(" "),
);

/** File name of the animated version in /emoji, or null when there is only a still one. */
export function animationName(emoji) {
  const name = [...emoji]
    .map((c) => c.codePointAt(0).toString(16))
    .filter((c) => c !== "fe0f")
    .join("_");
  return ANIMATED.has(name) ? name : null;
}

export const splitEmoji = (text) => [...new Intl.Segmenter().segment(text)].map((s) => s.segment).filter((s) => s.trim());
