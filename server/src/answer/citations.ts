/** Removes every whitespace character so line wrapping and spacing never decide a match. */
function withoutWhitespace(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, "");
}

/** True when `quote` appears in `sourceText`, ignoring whitespace. An empty quote never matches. */
export function isQuoteInSource(quote: string, sourceText: string): boolean {
  const needle = withoutWhitespace(quote);
  return needle.length > 0 && withoutWhitespace(sourceText).includes(needle);
}
