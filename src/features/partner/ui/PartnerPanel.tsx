import { Check, Copy, PencilLine, SendHorizontal, Square, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { linesWritten, replyParts, type PartnerMessage } from "../../../entities/coding";
import { Button } from "../../../shared/components/ui/button";

type PartnerPanelProps = {
  messages: PartnerMessage[];
  /** It's working on an answer. */
  writing: boolean;
  error?: string;
  /** The model it runs on, e.g. "haiku". */
  model?: string;
  interviewerName: string;
  /** Resolves to false when the message wasn't sent, so it stays in the box. */
  onAsk: (text: string) => boolean;
  onStop: () => void;
  /** Takes back what it wrote with this answer. False when those lines have been changed since. */
  onUndo: (index: number) => boolean;
  /** Writing to the partner counts as being busy, like writing code. */
  onTyping: () => void;
};

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <div className="partner-code">
      <pre>{code}</pre>
      <Button type="button" variant="ghost" size="sm" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))}>
        {copied ? <Check aria-hidden="true" size={13} /> : <Copy aria-hidden="true" size={13} />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

const lines = (n: number) => `${n} ${n === 1 ? "line" : "lines"}`;

/** What an answer did in the editor, and the way back. */
function Written({ message, onUndo }: { message: PartnerMessage; onUndo: () => boolean }) {
  const [stuck, setStuck] = useState(false);
  const { added, removed } = linesWritten(message);
  const what = [added.length || !removed.length ? `wrote ${lines(added.length)}` : "", removed.length ? `took out ${lines(removed.length)}` : ""].filter(Boolean).join(", ");
  return (
    <div className="partner-wrote">
      <PencilLine aria-hidden="true" size={13} />
      <span>{message.wrote?.undone ? "Undone" : `In your code: ${what}`}</span>
      {message.wrote?.undone ? null : (
        <Button type="button" variant="ghost" size="sm" onClick={() => setStuck(!onUndo())}>
          <Undo2 aria-hidden="true" size={13} /> Undo
        </Button>
      )}
      {stuck && !message.wrote?.undone ? <small>These lines have changed since, so nothing was undone. Ctrl+Z, or Cmd+Z on a Mac, goes back step by step.</small> : null}
    </div>
  );
}

function Reply({ message, onUndo }: { message: PartnerMessage; onUndo: () => boolean }) {
  const { text, wrote } = message;
  return (
    <div className="partner-reply">
      {replyParts(text).map((part, i) =>
        part.code ? (
          <CodeBlock key={i} code={part.text} />
        ) : (
          <p key={i}>{part.text.split("`").map((t, j) => (j % 2 ? <code key={j}>{t}</code> : t))}</p>
        ),
      )}
      {wrote ? <Written message={message} onUndo={onUndo} /> : null}
    </div>
  );
}

/** The AI partner: it asks about what you've left open, then writes the code you guide it to. */
export function PartnerPanel({ messages, writing, error, model, interviewerName, onAsk, onStop, onUndo, onTyping }: PartnerPanelProps) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, writing]);

  function send() {
    const text = draft.trim();
    if (text && !writing && onAsk(text)) setDraft("");
  }

  return (
    <section className="partner-panel" aria-label="AI partner">
      <div className="partner-messages">
        {messages.length === 0 && !writing ? (
          <div className="partner-hint">
            <p>Tell your partner what to write and it writes it into your code. If you leave something open, it asks first. It also answers Java questions.</p>
            <p>The design is yours: it won&apos;t pick your classes, solve the problem or tell you if you&apos;re right. You can undo what it writes. {interviewerName} reads along.</p>
            {model ? <p>It runs on {model[0].toUpperCase() + model.slice(1)}, the smallest model you have, so check its work.</p> : null}
          </div>
        ) : null}
        {messages.map((m, i) =>
          m.from === "you" ? (
            <p key={i} className="partner-ask">
              {m.text}
            </p>
          ) : (
            <Reply key={i} message={m} onUndo={() => onUndo(i)} />
          ),
        )}
        {writing ? <p className="partner-waiting">Writing...</p> : null}
        {error ? <p className="partner-error">{error}</p> : null}
        <div ref={endRef} />
      </div>
      <div className="partner-input">
        <textarea
          value={draft}
          rows={3}
          placeholder="Say what to write, or ask about Java"
          aria-label="Message to your AI partner"
          onChange={(e) => {
            setDraft(e.target.value);
            onTyping();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        {writing ? (
          <Button type="button" variant="outline" size="icon" aria-label="Stop your AI partner" title="Stop" onClick={onStop}>
            <Square aria-hidden="true" size={13} />
          </Button>
        ) : (
          <Button type="button" size="icon" aria-label="Ask your AI partner" title="Send (Enter)" disabled={!draft.trim()} onClick={send}>
            <SendHorizontal aria-hidden="true" size={15} />
          </Button>
        )}
      </div>
    </section>
  );
}
