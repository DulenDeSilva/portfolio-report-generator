import { existsSync } from "node:fs";
import path from "node:path";

export const LETTER_FONT_STYLES = ["times", "arial", "calibri", "cambria", "georgia", "courier"] as const;
export type LetterFontStyle = (typeof LETTER_FONT_STYLES)[number];

export const LETTER_FONT_SIZES = [9, 10, 11, 12, 13, 14] as const;
export type LetterFontSize = (typeof LETTER_FONT_SIZES)[number];

export const DEFAULT_LETTER_FONT: LetterFontStyle = "times";
export const DEFAULT_LETTER_FONT_SIZE: LetterFontSize = 10;

export interface LetterBodyFont {
  style: LetterFontStyle;
  sizePt: LetterFontSize;
}

export interface LetterFontFaces {
  style: LetterFontStyle;
  sizePt: LetterFontSize;
  tableSizePt: number;
  css: string;
  docx: string;
  pdf: {
    regular: string;
    bold: string;
    regularFile?: string;
    boldFile?: string;
    regularFamily?: string;
    boldFamily?: string;
  };
}

const FONT_FILES: Record<
  LetterFontStyle,
  {
    css: string;
    docx: string;
    regular: string;
    bold: string;
    pdfRegular: string;
    pdfBold: string;
    regularFamily?: string;
    boldFamily?: string;
  }
> = {
  times: {
    css: '"Times New Roman", Times, serif',
    docx: "Times New Roman",
    regular: "times.ttf",
    bold: "timesbd.ttf",
    pdfRegular: "Times-Roman",
    pdfBold: "Times-Bold",
  },
  arial: {
    css: "Arial, Helvetica, sans-serif",
    docx: "Arial",
    regular: "arial.ttf",
    bold: "arialbd.ttf",
    pdfRegular: "Helvetica",
    pdfBold: "Helvetica-Bold",
  },
  calibri: {
    css: "Calibri, Arial, sans-serif",
    docx: "Calibri",
    regular: "calibri.ttf",
    bold: "calibrib.ttf",
    pdfRegular: "Helvetica",
    pdfBold: "Helvetica-Bold",
  },
  cambria: {
    css: "Cambria, Georgia, 'Times New Roman', serif",
    docx: "Cambria",
    regular: "cambria.ttc",
    bold: "cambriab.ttf",
    pdfRegular: "Times-Roman",
    pdfBold: "Times-Bold",
    regularFamily: "Cambria",
  },
  georgia: {
    css: "Georgia, 'Times New Roman', serif",
    docx: "Georgia",
    regular: "georgia.ttf",
    bold: "georgiab.ttf",
    pdfRegular: "Times-Roman",
    pdfBold: "Times-Bold",
  },
  courier: {
    css: '"Courier New", Courier, monospace',
    docx: "Courier New",
    regular: "cour.ttf",
    bold: "courbd.ttf",
    pdfRegular: "Courier",
    pdfBold: "Courier-Bold",
  },
};

function fontDir(): string {
  return path.join(process.env.WINDIR ?? "C:\\Windows", "Fonts");
}

function existingFont(fileName: string): string | undefined {
  const file = path.join(fontDir(), fileName);
  return existsSync(file) ? file : undefined;
}

export function letterFontStyleFromBody(body: Record<string, unknown>): LetterFontStyle {
  const raw = String(body.fontStyle ?? body.font ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
  if (raw === "arial" || raw === "helvetica" || raw === "sans" || raw === "sans-serif") return "arial";
  if (raw === "calibri") return "calibri";
  if (raw === "cambria") return "cambria";
  if (raw === "georgia") return "georgia";
  if (raw === "courier" || raw === "courier-new" || raw === "mono" || raw === "monospace") return "courier";
  return "times";
}

export function letterFontSizeFromBody(body: Record<string, unknown>): LetterFontSize {
  const raw = String(body.fontSize ?? "")
    .trim()
    .toLowerCase()
    .replace(/pt$/, "");
  const size = Number(raw);
  if ((LETTER_FONT_SIZES as readonly number[]).includes(size)) return size as LetterFontSize;
  return DEFAULT_LETTER_FONT_SIZE;
}

export function letterBodyFontFromBody(body: Record<string, unknown>): LetterBodyFont {
  return {
    style: letterFontStyleFromBody(body),
    sizePt: letterFontSizeFromBody(body),
  };
}

export function resolveLetterBodyFont(font?: Partial<LetterBodyFont> | null): LetterFontFaces {
  const style = font?.style && FONT_FILES[font.style] ? font.style : DEFAULT_LETTER_FONT;
  const sizePt =
    font?.sizePt && (LETTER_FONT_SIZES as readonly number[]).includes(font.sizePt)
      ? font.sizePt
      : DEFAULT_LETTER_FONT_SIZE;
  const faces = FONT_FILES[style];
  return {
    style,
    sizePt,
    tableSizePt: Math.max(8, sizePt - 2),
    css: faces.css,
    docx: faces.docx,
    pdf: {
      regular: faces.pdfRegular,
      bold: faces.pdfBold,
      regularFile: existingFont(faces.regular),
      boldFile: existingFont(faces.bold),
      regularFamily: faces.regularFamily,
      boldFamily: faces.boldFamily,
    },
  };
}

export function defaultLetterBodyFont(): LetterBodyFont {
  return { style: DEFAULT_LETTER_FONT, sizePt: DEFAULT_LETTER_FONT_SIZE };
}
