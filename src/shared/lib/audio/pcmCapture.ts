const TARGET_SAMPLE_RATE = 16000;

const WORKLET_CODE = `
class PcmProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0]) {
      this.port.postMessage({ audio: input[0] });
    }
    return true;
  }
}
registerProcessor("pcm-processor", PcmProcessor);
`;

let sharedCtx: AudioContext | null = null;
let sharedWorkletReady: Promise<void> | null = null;

export function ensureSharedCtx(): Promise<AudioContext> {
  if (sharedCtx) return Promise.resolve(sharedCtx);
  sharedCtx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
  const blob = new Blob([WORKLET_CODE], { type: "application/javascript" });
  const url = URL.createObjectURL(blob);
  sharedWorkletReady = sharedCtx.audioWorklet.addModule(url).then(() => {
    URL.revokeObjectURL(url);
  });
  return sharedWorkletReady.then(() => sharedCtx!);
}
