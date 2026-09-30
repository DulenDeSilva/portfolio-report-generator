import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GlobalFonts } from "@napi-rs/canvas";

/**
 * Chart PNGs ask for Arial / Times New Roman / Courier New.
 * Those faces exist on Windows but not on a typical Ubuntu host, so labels
 * vanish in production. Liberation is metric-compatible and is registered
 * under those family names for every chart.
 */
const FONTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../assets/fonts");

const FACES: Array<{ file: string; family: string }> = [
  { file: "LiberationSans-Regular.ttf", family: "Arial" },
  { file: "LiberationSans-Bold.ttf", family: "Arial" },
  { file: "LiberationSans-Italic.ttf", family: "Arial" },
  { file: "LiberationSans-BoldItalic.ttf", family: "Arial" },
  { file: "LiberationSerif-Regular.ttf", family: "Times New Roman" },
  { file: "LiberationSerif-Bold.ttf", family: "Times New Roman" },
  { file: "LiberationSerif-Italic.ttf", family: "Times New Roman" },
  { file: "LiberationSerif-BoldItalic.ttf", family: "Times New Roman" },
  { file: "LiberationMono-Regular.ttf", family: "Courier New" },
  { file: "LiberationMono-Bold.ttf", family: "Courier New" },
  { file: "LiberationMono-Italic.ttf", family: "Courier New" },
  { file: "LiberationMono-BoldItalic.ttf", family: "Courier New" },
];

let registered = false;

export function registerChartFonts(): void {
  if (registered) return;
  for (const face of FACES) {
    const ok = GlobalFonts.registerFromPath(join(FONTS_DIR, face.file), face.family);
    if (!ok) {
      throw new Error(`Failed to register chart font ${face.file} as "${face.family}".`);
    }
  }
  registered = true;
}
