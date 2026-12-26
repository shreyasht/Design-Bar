import { AudioRecorder } from "./AudioRecorder";
import { transcribeAudio } from "../ai/localMode";

/** Push-to-talk: records while you hold the floor, then has Whisper write it down. */
export class VoiceInput {
  private audioRecorder = new AudioRecorder();

  startListening(): Promise<void> {
    return this.audioRecorder.start();
  }

  async stopAndTranscribe(): Promise<string> {
    const segments = await transcribeAudio(await this.audioRecorder.stop());
    return segments.map((s) => s.text).join(" ");
  }

  /** Close the mic and drop what was said. */
  cancel(): void {
    void this.audioRecorder.stop();
  }
}
