import { indentWithTab } from "@codemirror/commands";
import { java } from "@codemirror/lang-java";
import { indentUnit } from "@codemirror/language";
import { Compartment, EditorState, Prec, type Extension } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, keymap } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { useEffect, useRef } from "react";
import type { CodeLanguage } from "../../../entities/coding";

const LANGUAGES: Record<CodeLanguage, () => Extension> = { java };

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
};

export function CodeEditor({ initialCode, version, language, theme, onChange, onRun }: CodeEditorProps) {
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
          EditorView.contentAttributes.of({ "aria-label": "Code editor" }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) latest.current.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => view.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, language]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: themeRef.current.reconfigure(theme === "dark" ? oneDark : []) });
  }, [theme]);

  return <div ref={hostRef} className="code-editor" />;
}
