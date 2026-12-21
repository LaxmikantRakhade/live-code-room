// Removes background noise from the microphone before it is sent (RNNoise in an AudioWorklet).
import { loadRnnoise, RnnoiseWorkletNode } from "@sapphi-red/web-noise-suppressor";
import workletUrl from "@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url";
import wasmUrl from "@sapphi-red/web-noise-suppressor/rnnoise.wasm?url";
import simdUrl from "@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url";

const START_TIMEOUT_MS = 5000;

const stopTracks = (stream) => stream.getTracks().forEach((t) => t.stop());

/**
 * Wraps a microphone stream. `stream` is what should be sent, `raw` is the untouched input.
 * Falls back to the raw microphone when the filter cannot run in this browser.
 */
export async function createMic(raw, enabled) {
  let ctx;
  let timer;
  try {
    ctx = new AudioContext({ sampleRate: 48000 }); // RNNoise only works at 48 kHz
    const start = async () => {
      const [wasmBinary] = await Promise.all([loadRnnoise({ url: wasmUrl, simdUrl }), ctx.audioWorklet.addModule(workletUrl), ctx.resume()]);
      return wasmBinary;
    };
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("timed out")), START_TIMEOUT_MS);
    });
    const wasmBinary = await Promise.race([start(), timeout]);

    const source = ctx.createMediaStreamSource(raw);
    const rumble = new BiquadFilterNode(ctx, { type: "highpass", frequency: 85 }); // fans, desk bumps
    const filter = new RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary });
    const output = new MediaStreamAudioDestinationNode(ctx, { channelCount: 1 });
    // The filter lowers speech by about 6 dB. Restore it, with a limiter so loud speech does not clip.
    const gain = new GainNode(ctx, { gain: 1.7 });
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.1 });
    rumble.connect(filter);
    gain.connect(limiter).connect(output);

    const setEnabled = (on) => {
      source.disconnect();
      filter.disconnect();
      source.connect(rumble);
      if (on) filter.connect(gain);
      else source.connect(output);
    };
    setEnabled(enabled);

    // Phones suspend audio during a regular call; pick up again afterwards.
    ctx.onstatechange = () => {
      if (ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => {});
    };

    return {
      raw,
      stream: output.stream,
      filterAvailable: true,
      setEnabled,
      stop() {
        ctx.onstatechange = null;
        stopTracks(raw);
        stopTracks(output.stream);
        filter.destroy();
        ctx.close().catch(() => {});
      },
    };
  } catch (err) {
    console.warn("Noise filter unavailable, using the plain microphone", err);
    ctx?.close().catch(() => {});
    return { raw, stream: raw, filterAvailable: false, setEnabled() {}, stop: () => stopTracks(raw) };
  } finally {
    clearTimeout(timer);
  }
}
