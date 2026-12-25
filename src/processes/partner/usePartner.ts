import { useCallback, useEffect, useRef, useState } from "react";
import { placeEdits, takeBack, type CodeChange, type PartnerMessage } from "../../entities/coding";
import { askPartner, notPlaced } from "../../features/partner";
import type { RecordedAction } from "../../features/recorder";
import type { Settings } from "../../features/settings";
import { LOCAL_AI, PARTNER_MODEL, fetchLocalAiInfo } from "../../shared/lib/ai/localMode";

type PartnerOptions = {
  settings: Settings;
  /** The open session; another one brings its own conversation. */
  sessionId?: string;
  /** The conversation as it was saved with the session. */
  saved?: PartnerMessage[];
  save: (messages: PartnerMessage[]) => void;
  /** The brief, the code, and all of what's true right now as text. */
  read: () => { brief: string; code: string; now: string };
  /** Changes the code in the editor. `show` marks the new lines. False when there's no editor. */
  change: (changes: CodeChange[], show: boolean) => boolean;
  record: (action: RecordedAction, text: string) => void;
};

/** The conversation with the AI partner in a low-level design interview. */
export function usePartner(options: PartnerOptions) {
  const { sessionId, saved } = options;
  const latest = useRef(options);
  latest.current = options;
  const [messages, setMessages] = useState<PartnerMessage[]>([]);
  const messagesRef = useRef<PartnerMessage[]>([]);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string>();
  const [model, setModel] = useState<string>();
  const askingRef = useRef<AbortController>();

  const keep = useCallback((next: PartnerMessage[]) => {
    messagesRef.current = next;
    setMessages(next);
  }, []);

  /** Lets go of a reply that's still coming, without keeping any of it. */
  const drop = useCallback(() => {
    askingRef.current?.abort();
    askingRef.current = undefined;
    setWriting(false);
    setError(undefined);
  }, []);

  useEffect(() => {
    if (LOCAL_AI) void fetchLocalAiInfo().then((info) => setModel(info?.models.partner));
  }, []);

  useEffect(() => {
    keep(saved ?? []);
    return drop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, saved]);

  const ask = useCallback(
    (text: string): boolean => {
      if (askingRef.current) return false;
      const controller = new AbortController();
      askingRef.current = controller;
      const { settings, read, record, save } = latest.current;
      const asked: PartnerMessage[] = [...messagesRef.current, { from: "you", text }];
      keep(asked);
      save(asked);
      record("partner_asked", text);
      setError(undefined);
      setWriting(true);
      const finish = (reply?: Awaited<ReturnType<typeof askPartner>>, problem?: string) => {
        if (askingRef.current !== controller) return; // another session, or a new interview
        askingRef.current = undefined;
        setWriting(false);
        setError(problem);
        if (!reply) return;
        const answer: PartnerMessage = { from: "partner", text: reply.text };
        // The code may have changed while it was writing, so the place is looked up only now.
        const placed = reply.edits.length ? placeEdits(latest.current.read().code, reply.edits) : undefined;
        if (reply.edits.length && !placed) answer.text = notPlaced(reply.edits);
        latest.current.record("partner_replied", answer.text);
        if (placed && latest.current.change(placed.changes, true)) answer.wrote = { pieces: placed.pieces, raw: reply.raw };
        const next: PartnerMessage[] = [...asked, answer];
        keep(next);
        latest.current.save(next);
      };
      const model = LOCAL_AI ? PARTNER_MODEL : settings.fastModel;
      void askPartner(settings.openRouterApiKey, model, { ...read(), messages: asked }, controller.signal).then(
        (reply) => finish(reply),
        (err) => finish(undefined, controller.signal.aborted ? undefined : err instanceof Error ? err.message : "Your AI partner couldn't answer."),
      );
      return true;
    },
    [keep],
  );

  /** Takes back what it wrote with this answer. False when those lines have been changed since. */
  const undo = useCallback(
    (index: number): boolean => {
      const { wrote } = messagesRef.current[index] ?? {};
      const back = wrote && !wrote.undone && takeBack(latest.current.read().code, wrote.pieces);
      if (!back || !latest.current.change(back, false)) return false;
      const next = messagesRef.current.map((m, i) => (i === index ? { ...m, wrote: { ...wrote, undone: true } } : m));
      keep(next);
      latest.current.save(next);
      return true;
    },
    [keep],
  );

  const clear = useCallback(() => {
    drop();
    keep([]);
    latest.current.save([]);
  }, [drop, keep]);

  return {
    messages,
    messagesRef,
    writing,
    error,
    model,
    ask,
    undo,
    stop: useCallback(() => askingRef.current?.abort(), []),
    clear,
    /** Whether it's writing right now. */
    isBusy: useCallback(() => askingRef.current !== undefined, []),
  };
}
