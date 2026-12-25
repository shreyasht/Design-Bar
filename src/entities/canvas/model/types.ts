import type { ExcalidrawElementData } from "../../../shared/types";
import type { CodingFile, SessionKind } from "../../coding";
import type { LeadershipFile } from "../../leadership";
import type { PersonalityPick } from "../../personality";
import type { TargetLevel } from "../../settings/model/types";

export type CanvasMeta = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** Missing means system design. */
  kind?: SessionKind;
  /** The level picked when the interview was started. Without one it follows Settings. */
  level?: TargetLevel;
  /** Who you asked to be interviewed by. Each time you start, a surprise is drawn again. */
  personality?: PersonalityPick;
};

export type CanvasIndex = {
  lastActiveId?: string;
  canvases: CanvasMeta[];
};

export type ExcalidrawFile = {
  type: "excalidraw";
  version?: number;
  source?: string;
  elements: ExcalidrawElementData[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
  /** Coding sessions keep their code here and have no drawing. */
  coding?: CodingFile;
  /** Leadership rounds keep their questions and your notes here, and have no drawing either. */
  leadership?: LeadershipFile;
};

export type CanvasTheme = "light" | "dark";

export function normalizeCanvasTheme(theme: unknown): CanvasTheme {
  return theme === "light" || theme === "dark" ? theme : "dark";
}
