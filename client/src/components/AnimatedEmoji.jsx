// Plays the animated version of an emoji. The plain character shows until it has loaded, and stays
// when there is no animation or motion is reduced.
import { useEffect, useRef, useState } from "react";
import { animationName } from "../emoji";
import { useSettings } from "../settings";

const cache = new Map(); // name -> promise of the animation data
const LOOPS = 3;

function load(name) {
  if (!cache.has(name)) {
    const request = fetch(`/emoji/${name}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));
    request.catch(() => cache.delete(name));
    cache.set(name, request);
  }
  return cache.get(name);
}

export default function AnimatedEmoji({ emoji, size }) {
  const boxRef = useRef(null);
  const playerRef = useRef(null);
  const [ready, setReady] = useState(false);
  const { reduceMotion } = useSettings();
  const name = reduceMotion ? null : animationName(emoji);

  useEffect(() => {
    if (!name) return;
    let cancelled = false;
    Promise.all([import("lottie-web/build/player/lottie_light"), load(name)])
      .then(([{ default: lottie }, data]) => {
        if (cancelled) return;
        // The player modifies its input, so every instance needs a copy.
        playerRef.current = lottie.loadAnimation({ container: boxRef.current, renderer: "svg", loop: LOOPS - 1, autoplay: true, animationData: structuredClone(data) });
        setReady(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
      setReady(false);
    };
  }, [name]);

  return (
    <span className="animated-emoji" style={{ width: size, height: size, fontSize: size * 0.8 }} role="img" aria-label={emoji} onMouseEnter={() => playerRef.current?.goToAndPlay(0, true)}>
      <span ref={boxRef} className="player" />
      {!ready && <span aria-hidden="true">{emoji}</span>}
    </span>
  );
}
