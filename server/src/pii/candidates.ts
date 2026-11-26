import type { PiiType } from "@cs/shared";

export interface RedactionSpan {
  type: PiiType;
  start: number;
  end: number;
  value: string;
}

/** A possible redaction; overlapping candidates are resolved by priority. */
export interface Candidate extends RedactionSpan {
  priority: number;
  /**
   * A name found by a strong trigger (a title, quotes): its other mentions in the same text or
   * transcript are redacted too. Names from weaker cues never spread.
   */
  propagates?: boolean;
  /**
   * A long span (an address) that keeps its uncovered pieces when a higher-priority candidate (a
   * phone inside it) overlaps it, instead of being dropped whole.
   */
  splittable?: boolean;
}

// Lower number wins when two candidates overlap.
export const PRIORITY = {
  email: 1,
  nationalId: 2,
  bankAccountStrict: 3,
  phone: 4,
  bankAccountDashed: 5,
  address: 6,
  titledName: 7,
  knownName: 8,
} as const;

export function toCandidate(type: PiiType, priority: number, start: number, value: string): Candidate {
  return { type, priority, start, end: start + value.length, value };
}

/** The same candidate, marked as a name whose other mentions are redacted too. */
export function propagating(candidate: Candidate): Candidate {
  return { ...candidate, propagates: true };
}

export function matchAll(text: string, pattern: RegExp): RegExpExecArray[] {
  return [...text.matchAll(pattern)];
}

export function occurrencesOf(text: string, value: string): number[] {
  const starts: number[] = [];
  for (let index = text.indexOf(value); index !== -1; index = text.indexOf(value, index + value.length)) {
    starts.push(index);
  }
  return starts;
}

export function overlapsAny(range: { start: number; end: number }, others: { start: number; end: number }[]): boolean {
  return others.some((other) => range.start < other.end && other.start < range.end);
}

/**
 * Highest-priority candidates first; a candidate overlapping an accepted one is dropped, except a
 * splittable one, which keeps the pieces no accepted candidate covers.
 */
export function pickNonOverlapping(candidates: Candidate[]): Candidate[] {
  const ordered = [...candidates].sort(
    (left, right) =>
      left.priority - right.priority || left.start - right.start || right.end - right.start - (left.end - left.start),
  );
  const accepted: Candidate[] = [];
  for (const candidate of ordered) {
    if (!overlapsAny(candidate, accepted)) accepted.push(candidate);
    else if (candidate.splittable) accepted.push(...piecesOutside(candidate, accepted));
  }
  return accepted.sort((left, right) => left.start - right.start);
}

// Separators left at the edge of a piece once a covered part is cut out of it.
const PIECE_EDGES = /^[\s,;:()\-–]+|[\s,;:()\-–]+$/g;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** The parts of a candidate that none of `covered` covers, trimmed of separators, as candidates. */
export function piecesOutside(candidate: Candidate, covered: { start: number; end: number }[]): Candidate[] {
  const blockers = covered.filter((range) => overlapsAny(candidate, [range])).sort((left, right) => left.start - right.start);
  const ranges: { start: number; end: number }[] = [];
  let cursor = candidate.start;
  for (const blocker of blockers) {
    if (blocker.start > cursor) ranges.push({ start: cursor, end: blocker.start });
    cursor = Math.max(cursor, blocker.end);
  }
  if (cursor < candidate.end) ranges.push({ start: cursor, end: candidate.end });
  return ranges.flatMap((range) => {
    const raw = candidate.value.slice(range.start - candidate.start, range.end - candidate.start);
    const value = raw.replace(PIECE_EDGES, "");
    if (!LETTER_OR_DIGIT.test(value)) return [];
    const start = range.start + raw.indexOf(value);
    return [{ ...candidate, start, end: start + value.length, value }];
  });
}

export function toSpan({ type, start, end, value }: Candidate): RedactionSpan {
  return { type, start, end, value };
}
