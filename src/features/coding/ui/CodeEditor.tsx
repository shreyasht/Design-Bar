import { indentWithTab, isolateHistory } from "@codemirror/commands";
import { java } from "@codemirror/lang-java";
import { indentUnit } from "@codemirror/language";
import { Compartment, EditorState, Prec, StateEffect, StateField, type Extension } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { Decoration, EditorView, keymap, type DecorationSet } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { useEffect, useRef, type MutableRefObject } from "react";
import type { CodeChange, CodeLanguage } from "../../../entities/coding";

const LANGUAGES: Record<CodeLanguage, () => Extension> = { java };

/** Changes the code from outside, as one step for Ctrl+Z. `show` marks the new lines until the next time. */
export type ChangeCode = (changes: CodeChange[], show?: boolean) => void;

const markLines = StateEffect.define<{ from: number; to: number }[]>();
const newLine = Decoration.line({ class: "code-new-line" });
const markedLines = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    for (const effect of tr.effects) {
      if (!effect.is(markLines)) continue;
      const starts = new Set<number>();
      for (const { from, to } of effect.value) {
        for (let at = from; at <= to; at = tr.state.doc.lineAt(at).to + 1) if (tr.state.doc.lineAt(at).text.trim()) starts.add(tr.state.doc.lineAt(at).from);
      }
      return Decoration.set([...starts].map((at) => newLine.range(at)), true);
    }
    return marks.map(tr.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

type CodeEditorProps = {
  /** Shown when the editor opens, and again whenever `version` changes. */
  initialCode: string;
  /** Change this to put `initialCode` in the editor again (another session, or a reset). */
  version: string;
  language: CodeLanguage;
  theme: "dark" | "light";
  onChange: (code: string) => void;
  /** Ctrl+Enter, or Cmd+Enter on a Mac. */
  onRun?: () => void;
  /** Gets the way to change the code from outside. */
  changeRef?: MutableRefObject<ChangeCode | undefined>;
};

export function CodeEditor({ initialCode, version, language, theme, onChange, onRun, changeRef }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView>();
  const themeRef = useRef(new Compartment());
  const latest = useRef({ onChange, onRun, theme });
  latest.current = { onChange, onRun, theme };

  useEffect(() => {
    const view = new EditorView({
      parent: hostRef.current!,
      state: EditorState.create({
        doc: initialCode,
        extensions: [
          Prec.highest(
            keymap.of([
              {
                key: "Mod-Enter",
                run: () => {
                  latest.current.onRun?.();
                  return true;
                },
              },
            ]),
          ),
          basicSetup,
          keymap.of([indentWithTab]),
          indentUnit.of("    "),
          LANGUAGES[language](),
          themeRef.current.of(latest.current.theme === "dark" ? oneDark : []),
          markedLines,
          EditorView.contentAttributes.of({ "aria-label": "Code editor" }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) latest.current.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;
    if (changeRef) {
      changeRef.current = (changes, show) => {
        const set = view.state.changes(changes);
        const written: { from: number; to: number }[] = [];
        // An inserted line break in front belongs to the line above.
        if (show) set.iterChanges((_a, _b, from, to, text) => written.push({ from: from + (text.toString().match(/^\n*/)?.[0].length ?? 0), to }));
        const last = written[written.length - 1];
        view.dispatch({
          changes: set,
          effects: [markLines.of(written), ...(last ? [EditorView.scrollIntoView(last.from, { y: "center" })] : [])],
          annotations: isolateHistory.of("full"),
          userEvent: "input.partner",
        });
      };
    }
    return () => {
      if (changeRef) changeRef.current = undefined;
      view.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, language]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: themeRef.current.reconfigure(theme === "dark" ? oneDark : []) });
  }, [theme]);

  return <div ref={hostRef} className="code-editor" />;
}
