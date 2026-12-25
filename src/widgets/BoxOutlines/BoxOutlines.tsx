import { useEffect, useState } from "react";
import { getCommonBounds } from "@excalidraw/excalidraw";
import { boxesAskedAbout } from "../../features/chatbot";
import { buildSceneGraph } from "../../shared/lib/canvas/sceneGraph";
import type { ExcalidrawElementData } from "../../shared/types";

export type OutlineCanvas = {
  /** Without the deleted ones. */
  getSceneElements: () => readonly ExcalidrawElementData[];
  getAppState: () => { scrollX: number; scrollY: number; zoom: { value: number } };
  /** Also called when the canvas is scrolled or zoomed. */
  onChange: (callback: () => void) => () => void;
};

type BoxOutlinesProps = {
  getCanvas: () => OutlineCanvas | undefined;
  /** What Hobbs is asking; the boxes he names in it get an outline. */
  question: string;
};

type Outline = { id: string; left: number; top: number; width: number; height: number };
/** Room between the box and its outline, on screen. */
const GAP = 7;

function outlinesFor(ids: string[], canvas: OutlineCanvas): Outline[] {
  const elements = canvas.getSceneElements();
  const { scrollX, scrollY, zoom } = canvas.getAppState();
  return ids.flatMap((id) => {
    // A box is one shape, or a group of them (a library icon).
    const parts = elements.filter((el) => el.id === id || el.groupIds.includes(id));
    if (!parts.length) return [];
    const [x1, y1, x2, y2] = getCommonBounds(parts as never);
    return [
      {
        id,
        left: (x1 + scrollX) * zoom.value - GAP,
        top: (y1 + scrollY) * zoom.value - GAP,
        width: (x2 - x1) * zoom.value + 2 * GAP,
        height: (y2 - y1) * zoom.value + 2 * GAP,
      },
    ];
  });
}

/**
 * A soft outline on the box Hobbs is asking about. It lies over the canvas and isn't part of the
 * drawing, so it never reaches the undo history, the recording or the judge.
 */
export function BoxOutlines({ getCanvas, question }: BoxOutlinesProps) {
  const [outlines, setOutlines] = useState<Outline[]>([]);

  useEffect(() => {
    const canvas = getCanvas();
    if (!canvas) return undefined;
    const ids = boxesAskedAbout(question, buildSceneGraph(canvas.getSceneElements()).nodes);
    if (!ids.length) return undefined;
    // Stay on the box while you move it, scroll or zoom.
    const place = () => setOutlines(outlinesFor(ids, canvas));
    place();
    const unsubscribe = canvas.onChange(place);
    return () => {
      unsubscribe();
      setOutlines([]);
    };
  }, [getCanvas, question]);

  return (
    <div className="box-outlines" aria-hidden="true">
      {outlines.map(({ id, ...style }) => (
        <span key={id} style={style} />
      ))}
    </div>
  );
}
