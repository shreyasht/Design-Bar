import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElementData } from "../../types";

type AddTextOptions = {
  text: string;
  x?: number;
  y?: number;
  width?: number;
  fontSize?: number;
  fontFamily?: number;
  theme?: "light" | "dark";
};

function wrapText(text: string, maxCharsPerLine: number): string {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    if (currentLine && currentLine.length + 1 + word.length > maxCharsPerLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = currentLine ? `${currentLine} ${word}` : word;
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }
  return lines.join("\n");
}

const FONT_WAIT_MS = 3000;

/**
 * Excalidraw measures the text when it's made. Before its handwriting font has arrived that comes
 * out too narrow, and the ends of the lines are cut off. So wait for the font, but not for ever.
 */
async function fontReady(text: string): Promise<void> {
  const font = document.fonts.load("28px Virgil", text).catch(() => undefined);
  await Promise.race([font, new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS))]);
}

export async function createTextElement(options: AddTextOptions): Promise<ExcalidrawElementData> {
  await fontReady(options.text);
  const fontSize = options.fontSize ?? 28;
  const charsPerLine = Math.floor((options.width ?? 800) / (fontSize * 0.55));
  const wrapped = wrapText(options.text, charsPerLine);

  const elements = convertToExcalidrawElements(
    [
      {
        type: "text",
        text: wrapped,
        x: options.x ?? 100,
        y: options.y ?? 100,
        fontSize,
        fontFamily: (options.fontFamily ?? 1) as 1 | 2 | 3 | 4,
        textAlign: "left",
        verticalAlign: "top",
        strokeColor: "hsl(0, 0%, 0%)",
        backgroundColor: "transparent",
        fillStyle: "solid",
        strokeWidth: 2,
        strokeStyle: "solid",
        roughness: 1,
        opacity: 100,
        roundness: null,
        containerId: null,
        originalText: wrapped,
        autoResize: true,
        lineHeight: 1.25 as unknown as number & { _brand: "unitlessLineHeight" },
      },
    ],
    { regenerateIds: false },
  );
  return elements[0] as ExcalidrawElementData;
}