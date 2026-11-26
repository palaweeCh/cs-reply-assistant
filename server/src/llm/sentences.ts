/** Longest piece quoted as one sentence; longer lines are cut at spaces (Thai phrase breaks). */
export const MAX_SENTENCE_CHARS = 220;

const LIST_MARKER = /^(?:[-*•]\s+|#+\s+|\d+\.\s+)/;

/**
 * Splits text into sentence-like pieces. Every piece is an exact substring of `text`, so it can be
 * quoted and verified verbatim.
 */
export function splitSentences(text: string): string[] {
  const pieces: string[] = [];
  for (const line of text.split("\n")) {
    const marker = LIST_MARKER.exec(line.trim());
    const content = (marker ? line.trim().slice(marker[0].length) : line).trim();
    if (content === "") continue;
    if (content.length <= MAX_SENTENCE_CHARS) {
      pieces.push(content);
      continue;
    }
    pieces.push(...packWords(content));
  }
  return pieces;
}

function packWords(line: string): string[] {
  const pieces: string[] = [];
  let start = -1;
  let end = -1;
  for (const word of line.matchAll(/\S+/g)) {
    const wordEnd = word.index + word[0].length;
    if (start !== -1 && wordEnd - start > MAX_SENTENCE_CHARS) {
      pieces.push(line.slice(start, end));
      start = -1;
    }
    if (start === -1) start = word.index;
    end = wordEnd;
  }
  if (start !== -1) pieces.push(line.slice(start, end));
  return pieces;
}

// Chat sentences end at a line break, at ? ! or a closing parenthesis, at a period after a Latin
// letter or digit (Thai abbreviations such as ป.ล. and น.ส. keep their periods), or after a polite
// particle; a postscript (ป.ล.) or a parenthetical note starts a new one.
const CHAT_SENTENCE_BREAK = /(?<=[?!)]|[A-Za-z0-9]\.)\s+|(?<=ครับ|ค่ะ|คะ|จ้า|จ้ะ)\s+|\s+(?=ป\.ล\.|\()/;

/** Splits a chat message into sentences, each trimmed; empty pieces are dropped. */
export function splitChatSentences(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(CHAT_SENTENCE_BREAK))
    .map((sentence) => sentence.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}
