export class AudioRecorder {
  private mediaRecorder?: MediaRecorder;
  private chunks: Blob[] = [];
  private stream?: MediaStream;
  /** How many of `chunks` have been handed to drainUnsaved() for crash-safe saving. */
  private drainedCount = 0;

  get mimeType(): string | undefined {
    return this.mediaRecorder?.mimeType;
  }

  /** Audio data recorded since the last call, for saving as it arrives. */
  drainUnsaved(): Blob[] {
    const fresh = this.chunks.slice(this.drainedCount);
    this.drainedCount = this.chunks.length;
    return fresh;
  }

  get isRecording(): boolean {
    return this.mediaRecorder?.state === "recording";
  }

  get isPaused(): boolean {
    return this.mediaRecorder?.state === "paused";
  }

  pause(): void {
    if (this.mediaRecorder?.state === "recording") {
      this.mediaRecorder.pause();
    }
  }

  resume(): void {
    if (this.mediaRecorder?.state === "paused") {
      this.mediaRecorder.resume();
    }
  }

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    const mimeType =
      getSupportedMimeType("audio/webm;codecs=opus") ??
      getSupportedMimeType("audio/webm") ??
      getSupportedMimeType("audio/ogg;codecs=opus");

    this.mediaRecorder = mimeType
      ? new MediaRecorder(this.stream, { mimeType })
      : new MediaRecorder(this.stream);

    this.chunks = [];
    this.drainedCount = 0;

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    this.mediaRecorder.start(200);
  }

  stop(): Promise<Blob> {
    return new Promise((resolve) => {
      const recorder = this.mediaRecorder;

      if (!recorder || recorder.state === "inactive") {
        const blob = new Blob(this.chunks, { type: recorder?.mimeType });
        this.chunks = [];
        this.drainedCount = 0;
        resolve(blob);
        return;
      }

      recorder.addEventListener("stop", () => {
        const blob = new Blob(this.chunks, { type: recorder.mimeType });
        this.chunks = [];
        this.drainedCount = 0;
        resolve(blob);
      }, { once: true });

      recorder.stop();
      this.stream?.getTracks().forEach((track) => track.stop());
    });
  }
}

function getSupportedMimeType(mimeType: string): string | undefined {
  return MediaRecorder.isTypeSupported(mimeType) ? mimeType : undefined;
}
