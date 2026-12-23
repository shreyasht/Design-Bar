#!/usr/bin/env node
// Stands in for Python running server/transcribe.py or server/tts.py in tests.
import { appendFileSync, statSync, writeFileSync } from "node:fs";
import readline from "node:readline";

const [script, mode] = process.argv.slice(2);
const isTts = script.endsWith("tts.py");
if (mode === "--check") {
  console.log(isTts ? "Kokoro ok" : "faster-whisper ok");
  process.exit(0);
}
if (mode !== "--serve") {
  console.log(JSON.stringify([{ startMs: 0, endMs: 1000, text: `one-off ${statSync(mode).size}` }]));
  process.exit(0);
}
console.log(JSON.stringify(isTts ? { ready: true, voices: ["bm_george", "af_heart"] } : { ready: true }));
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (isTts) {
    const req = JSON.parse(line);
    // A tiny valid WAV: 44-byte header + silence.
    const data = Buffer.alloc(480);
    const header = Buffer.alloc(44);
    header.write("RIFF", 0);
    header.writeUInt32LE(36 + data.length, 4);
    header.write("WAVEfmt ", 8);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(24000, 24);
    header.writeUInt32LE(48000, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write("data", 36);
    header.writeUInt32LE(data.length, 40);
    // "slow" takes a moment, so tests can drop what's queued behind it.
    if (process.env.FAKE_TTS_LOG) appendFileSync(process.env.FAKE_TTS_LOG, `${req.text}\n`);
    if (req.text === "slow") Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
    writeFileSync(req.out, Buffer.concat([header, data]));
    console.log(JSON.stringify({ ok: true }));
    return;
  }
  const req = line.startsWith("{") ? JSON.parse(line) : { path: line, quick: false };
  console.log(
    JSON.stringify({ segments: [{ startMs: 0, endMs: 900, text: `${req.quick ? "quick" : "full"} ${statSync(req.path).size}` }] }),
  );
});
