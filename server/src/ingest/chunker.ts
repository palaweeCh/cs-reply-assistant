/** Sections up to this size stay one chunk, so a short manual page is never cut in half. */
export const MAX_WHOLE_SECTION_CHARS = 1000;
/** Longer text is packed into chunks of about this many characters. */
export const TARGET_CHUNK_CHARS = 700;
/** Each split chunk repeats about this much of the end of the previous chunk. */
export const CHUNK_OVERLAP_CHARS = 100;

const wordSegmenter = new Intl.Segmenter("th", { granularity: "word" });

interface TextUnit {
  text: string;
  startsParagraph: boolean;
}

/**
 * Splits a document body into self-describing chunks: each chunk starts with the document title.
 * Short bodies stay whole; long ones split on paragraph, then sentence/phrase, then word boundaries.
 */
export function chunkDocument(title: string, content: string): string[] {
  const body = content.trim();
  if (body.length <= MAX_WHOLE_SECTION_CHARS) return [withTitle(title, body)];
  return packUnits(splitIntoUnits(body)).map((chunkBody) => withTitle(title, chunkBody));
}

function withTitle(title: string, body: string): string {
  return `${title}\n${body}`;
}

function splitIntoUnits(body: string): TextUnit[] {
  return body
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .flatMap((paragraph) => {
      const pieces = paragraph.length <= TARGET_CHUNK_CHARS ? [paragraph] : splitParagraph(paragraph);
      return pieces.map((text, index) => ({ text, startsParagraph: index === 0 }));
    });
}

/** Thai separates sentences and phrases with spaces, so any line break or space is a candidate cut. */
function splitParagraph(paragraph: string): string[] {
  return paragraph
    .split(/\n|(?<=\S)\s+(?=\S)/)
    .map((piece) => piece.trim())
    .filter(Boolean)
    .flatMap((piece) => (piece.length <= TARGET_CHUNK_CHARS ? [piece] : splitByWords(piece)));
}

/** Last resort for a run with no whitespace: cut between words, never inside one. */
function splitByWords(text: string): string[] {
  const pieces: string[] = [];
  let current = "";
  for (const { segment } of wordSegmenter.segment(text)) {
    if (current.length + segment.length > TARGET_CHUNK_CHARS && current !== "") {
      pieces.push(current);
      current = "";
    }
    current += segment;
  }
  if (current !== "") pieces.push(current);
  return pieces;
}

function packUnits(units: TextUnit[]): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const unit of units) {
    const joined = current === "" ? unit.text : `${current}${unit.startsParagraph ? "\n\n" : " "}${unit.text}`;
    if (joined.length <= TARGET_CHUNK_CHARS || current === "") {
      current = joined;
      continue;
    }
    chunks.push(current);
    const overlap = overlapTail(current);
    current = overlap === "" ? unit.text : `${overlap} ${unit.text}`;
  }
  if (current !== "") chunks.push(current);
  return chunks;
}

/** About CHUNK_OVERLAP_CHARS from the end of a chunk, starting at a word boundary. */
function overlapTail(chunk: string): string {
  const tail = chunk.slice(-CHUNK_OVERLAP_CHARS);
  const words = [...wordSegmenter.segment(tail)].map((segment) => segment.segment);
  // The first segment may be a word cut in half by the slice; drop it.
  return words.slice(1).join("").trim();
}
