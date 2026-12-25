import { useEffect } from "react";
import { LOCAL_AI } from "../../shared/lib/ai/localMode";

/**
 * The local server stops the voice, Whisper and the AI tool when no interview has needed them for a
 * while. Opening an interview loads them again. While it runs, an open connection keeps them, so a
 * long silence never counts as idle (browsers slow timers down in a tab you aren't looking at).
 */
export function useKeepAiLoaded(running: boolean) {
  useEffect(() => {
    if (LOCAL_AI) void fetch("/api/interview", { method: "POST" }).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!LOCAL_AI || !running) return undefined;
    const connection = new EventSource("/api/interview");
    return () => connection.close();
  }, [running]);
}
