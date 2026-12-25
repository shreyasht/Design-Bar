import { Check, Copy, SendHorizontal, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { replyParts, type PartnerMessage } from "../../../entities/coding";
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

function Reply({ text }: { text: string }) {
  return (
    <div className="partner-reply">
      {replyParts(text).map((part, i) =>
        part.code ? (
          <CodeBlock key={i} code={part.text} />
        ) : (
          <p key={i}>{part.text.split("`").map((t, j) => (j % 2 ? <code key={j}>{t}</code> : t))}</p>
        ),
      )}
    </div>
  );
}

/** The AI partner: it knows Java and writes small pieces you describe; you decide what goes into the editor. */
export function PartnerPanel({ messages, writing, error, model, interviewerName, onAsk, onStop, onTyping }: PartnerPanelProps) {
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
            <p>Your partner answers Java questions and writes small pieces you describe. It sees your editor but can&apos;t change it.</p>
            <p>The design is yours: it won&apos;t pick your classes, solve the problem or tell you if you&apos;re right. {interviewerName} reads along.</p>
            {model ? <p>It runs on {model[0].toUpperCase() + model.slice(1)}, the smallest model you have, so check its work.</p> : null}
          </div>
        ) : null}
        {messages.map((m, i) =>
          m.from === "you" ? (
            <p key={i} className="partner-ask">
              {m.text}
            </p>
          ) : (
            <Reply key={i} text={m.text} />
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
          placeholder="Ask about Java, or describe one method"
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
