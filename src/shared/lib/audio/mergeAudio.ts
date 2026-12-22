// Join several separately recorded audio files (e.g. before and after a crash)
// into one WAV file, so playback and transcription see one continuous recording.

const SAMPLE_RATE = 16000;

async function decodeToMono(blob: Blob): Promise<Float32Array | null> {
  try {
    const ctx = new OfflineAudioContext(1, 1, SAMPLE_RATE);
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    if (audio.numberOfChannels === 1) return audio.getChannelData(0).slice();
    const mono = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const data = audio.getChannelData(c);
      for (let i = 0; i < data.length; i++) mono[i] += data[i] / audio.numberOfChannels;
    }
    return mono;
  } catch (err) {
    console.warn("Could not decode an audio part; it will be skipped:", err);
    return null;
  }
}

export function encodeWav(samples: Float32Array, sampleRate = SAMPLE_RATE): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

/** Returns one Blob for all parts. With a single part, returns it unchanged. */
export async function mergeAudioParts(parts: Blob[]): Promise<Blob | undefined> {
  const nonEmpty = parts.filter((p) => p.size > 0);
  if (nonEmpty.length === 0) return undefined;
  if (nonEmpty.length === 1) return nonEmpty[0];
  const decoded = (await Promise.all(nonEmpty.map(decodeToMono))).filter(
    (d): d is Float32Array => d != null,
  );
  if (decoded.length === 0) return nonEmpty[nonEmpty.length - 1];
  const total = decoded.reduce((sum, d) => sum + d.length, 0);
  const joined = new Float32Array(total);
  let at = 0;
  for (const d of decoded) {
    joined.set(d, at);
    at += d.length;
  }
  return encodeWav(joined);
}
