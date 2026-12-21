/** Left page margin for every audit letter. */
export const LETTER_LEFT_MARGIN_CM = 2;

/** PDF points. 1 inch is 72 pt and 2.54 cm. */
export const LETTER_LEFT_MARGIN_PT = (LETTER_LEFT_MARGIN_CM * 72) / 2.54;

/** Word twips. 1 inch is 1440 twips. */
export const LETTER_LEFT_MARGIN_TWIPS = Math.round((LETTER_LEFT_MARGIN_CM * 1440) / 2.54);

export const LETTER_PDF_RIGHT_MARGIN_PT = 50;
export const LETTER_PDF_PAGE_WIDTH_PT = 595.28;
export const LETTER_PDF_CONTENT_WIDTH_PT =
  LETTER_PDF_PAGE_WIDTH_PT - LETTER_LEFT_MARGIN_PT - LETTER_PDF_RIGHT_MARGIN_PT;
export const LETTER_PDF_RIGHT_EDGE_PT = LETTER_PDF_PAGE_WIDTH_PT - LETTER_PDF_RIGHT_MARGIN_PT;
