// Locates a cited quote inside its snippet the way the server verifies it: ignoring whitespace.

export interface TextPart {
  text: string;
  highlight: boolean;
}

export function findQuoteRange(snippet: string, quote: string): { start: number; end: number } | null {
  const positions: number[] = [];
  let compact = "";
  for (let i = 0; i < snippet.length; i++) {
    const ch = snippet.charAt(i);
    if (/\s/.test(ch)) continue;
    positions.push(i);
    compact += ch;
  }
  const needle = quote.replace(/\s+/g, "");
  if (needle === "") return null;

  let at = compact.indexOf(needle);
  if (at === -1) at = compact.toLowerCase().indexOf(needle.toLowerCase());
  if (at === -1) return null;

  const start = positions[at];
  const last = positions[at + needle.length - 1];
  if (start === undefined || last === undefined) return null;
  return { start, end: last + 1 };
}

export function splitByQuote(snippet: string, quote: string | null): TextPart[] {
  const range = quote ? findQuoteRange(snippet, quote) : null;
  if (!range) return [{ text: snippet, highlight: false }];
  return [
    { text: snippet.slice(0, range.start), highlight: false },
    { text: snippet.slice(range.start, range.end), highlight: true },
    { text: snippet.slice(range.end), highlight: false },
  ].filter((part) => part.text !== "");
}
