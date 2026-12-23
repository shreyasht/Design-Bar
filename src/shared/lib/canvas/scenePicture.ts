import { exportToCanvas, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElementData } from "../../types";
import type { ChatPicture } from "../ai/localMode";

/** Longest side of the picture: enough to read labels, small enough to stay cheap to send. */
const MAX_SIDE_PX = 1568;

/** The canvas as a PNG on white, for the judge. Undefined when nothing is drawn or it can't be rendered. */
export async function scenePicture(elements: readonly ExcalidrawElementData[]): Promise<ChatPicture | undefined> {
  const drawn = elements.filter((el) => el && !el.isDeleted && (el.type !== "text" || String(el.text ?? "").trim()));
  if (drawn.length === 0) return undefined;
  try {
    const restored = restoreElements(drawn as unknown as Parameters<typeof restoreElements>[0], null);
    const canvas = await exportToCanvas({
      elements: restored as unknown as Parameters<typeof exportToCanvas>[0]["elements"],
      appState: { viewBackgroundColor: "#ffffff", theme: "light", exportBackground: true },
      files: null,
      exportPadding: 20,
      maxWidthOrHeight: MAX_SIDE_PX,
    });
    return { mediaType: "image/png", data: canvas.toDataURL("image/png").split(",")[1] };
  } catch (err) {
    console.warn("Couldn't draw the canvas picture for the judge; it will use the text form alone:", err);
    return undefined;
  }
}
