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
