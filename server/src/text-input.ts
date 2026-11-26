// Format characters: zero-width space/joiners, word joiner, soft hyphen, BOM, bidi marks.
const FORMAT_CHARACTERS = /\p{Cf}/gu;
// Full-width ASCII variants U+FF01–U+FF5E (！…～) sit 0xFEE0 above their ASCII originals.
const FULL_WIDTH_ASCII = /[！-～]/g;
const FULL_WIDTH_OFFSET = 0xfee0;
const DECIMAL_DIGIT = /\p{Nd}/u;
const NON_ASCII_DECIMAL_DIGIT = /(?![0-9])\p{Nd}/gu;
const DIGITS_PER_RUN = 10;

/**
 * Normalizes text before anything inspects it: drops invisible format characters, maps full-width
 * ASCII and every Unicode decimal digit (Thai ๐–๙, Arabic-Indic, …) to ASCII, then NFC.
 * Deliberately not NFKC, which decomposes Thai SARA AM (ำ) and breaks search and quotes.
 */
export function cleanInput(text: string): string {
  return text
    .replace(FORMAT_CHARACTERS, "")
    .replace(FULL_WIDTH_ASCII, (character) => String.fromCharCode(character.charCodeAt(0) - FULL_WIDTH_OFFSET))
    .replace(NON_ASCII_DECIMAL_DIGIT, (digit) => String(decimalDigitValue(digit)))
    .normalize("NFC");
}

/**
 * Unicode encodes each script's digits 0–9 as one contiguous run (some runs repeat, e.g. the
 * mathematical digits), so a digit's value is its distance from the run start, modulo 10.
 */
function decimalDigitValue(digit: string): number {
  const codePoint = digit.codePointAt(0) ?? 0;
  let runStart = codePoint;
  while (DECIMAL_DIGIT.test(String.fromCodePoint(runStart - 1))) runStart -= 1;
  return (codePoint - runStart) % DIGITS_PER_RUN;
}

/** Query strings and env files use empty values for "unset" (`?order_id=`, `KEY=`). */
export function emptyToUndefined(value: unknown): unknown {
  return value === "" ? undefined : value;
}
