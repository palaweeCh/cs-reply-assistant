import type { PiiType, RedactionSummary } from "@cs/shared";
import { cleanInput } from "../text-input.js";
import { findAddresses, findPlaceNames } from "./address-rules.js";
import {
  occurrencesOf,
  overlapsAny,
  pickNonOverlapping,
  piecesOutside,
  toSpan,
  type Candidate,
  type RedactionSpan,
} from "./candidates.js";
import {
  findBankAccounts,
  findEmails,
  findKeywordAnchoredNumbers,
  findNationalIds,
  findPhones,
  isPersonalInContext,
  phoneDigits,
} from "./contact-rules.js";
import { findKnownNames, findNames, findRelatedNames, propagatingNameParts } from "./name-rules.js";

export type { RedactionSpan } from "./candidates.js";

export const PII_TYPES: readonly PiiType[] = ["name", "phone", "national_id", "email", "bank_account", "address"];

export const PII_PLACEHOLDERS: Record<PiiType, string> = {
  name: "[ชื่อ]",
  phone: "[เบอร์โทร]",
  national_id: "[เลขบัตรประชาชน]",
  email: "[อีเมล]",
  bank_account: "[เลขบัญชี]",
  address: "[ที่อยู่]",
};

const ANY_PLACEHOLDER = new RegExp(
  Object.values(PII_PLACEHOLDERS)
    .map((placeholder) => placeholder.replace(/[[\]]/g, "\\$&"))
    .join("|"),
  "g",
);
const PHONE_LIKE = /^\+?[\d\s().-]{9,}$/;
const MIN_KNOWN_NAME_LENGTH = 2;

/** Drops redaction placeholders, e.g. before searching: they carry no topic. */
export function withoutPlaceholders(text: string): string {
  return text.replace(ANY_PLACEHOLDER, " ").replace(/\s+/g, " ").trim();
}

export interface RedactionResult {
  text: string;
  spans: RedactionSpan[];
  summary: RedactionSummary[];
  /** Names found here by strong triggers (titles, quotes), for redacting them elsewhere in the transcript. */
  names: string[];
}

export interface RedactOptions {
  /** Exact names known to belong to a person in this text (e.g. the chat customer's name parts). */
  knownNames?: string[];
  /** Names found elsewhere in the same transcript; redacted here where they appear as whole words. */
  relatedNames?: string[];
  /** Exact strings that are never redacted (e.g. the company's own contacts); phones match by digits. */
  allowlist?: string[];
}

/**
 * Removes personal data from free text with fixed rules (no model): emails, Thai national ids
 * (checksum-validated), bank accounts, Thai phone numbers, street addresses (Thai or English, whole
 * or partial) and person names (after a title, in a self-introduction, in quotes, Latin names, exact
 * known names, and every later mention of a name found). Each value becomes a placeholder such as
 * [เบอร์โทร]. An address outranks a name inside it (อ.สันทราย is a district, not a person), while a
 * phone or other number inside an address keeps its own placeholder. The text is cleaned first
 * (cleanInput), so invisible or look-alike characters cannot hide a value; the returned text and
 * spans refer to the cleaned text.
 */
export function redact(rawText: string, options: RedactOptions = {}): RedactionResult {
  const text = cleanInput(rawText);
  const keep = keepFilter(text, (options.allowlist ?? []).map(cleanInput), findPlaceNames(text));
  const ruleCandidates = [
    ...findEmails(text),
    ...findNationalIds(text),
    ...findBankAccounts(text),
    ...findPhones(text),
    ...findKeywordAnchoredNumbers(text),
    ...findAddresses(text),
    ...findNames(text),
  ].flatMap(keep);
  const names = propagatingNameParts(pickNonOverlapping(ruleCandidates));
  const spans = pickNonOverlapping(
    [
      ...ruleCandidates,
      ...findKnownNames(text, (options.knownNames ?? []).map(cleanInput)),
      ...findRelatedNames(text, [...names, ...(options.relatedNames ?? [])]),
    ].flatMap(keep),
  ).map(toSpan);

  let output = "";
  let cursor = 0;
  for (const span of spans) {
    output += text.slice(cursor, span.start) + PII_PLACEHOLDERS[span.type];
    cursor = span.end;
  }
  output += text.slice(cursor);
  return { text: output, spans, summary: summarizeSpans(spans), names };
}

/**
 * Drops candidates that are marked non-personal by context, allowlisted phones (compared by digits)
 * and names that sit on a confirmed place name. A candidate overlapping an allowlisted text is
 * dropped too, except a name or an address, which keeps the part outside it: in "คุณสมศรี ใบเตยช็อป"
 * the shop name is kept and the person's name is still removed.
 */
function keepFilter(
  text: string,
  allowlist: string[],
  places: { start: number; end: number }[],
): (candidate: Candidate) => Candidate[] {
  const allowed = allowlist
    .filter((value) => value.length > 0)
    .flatMap((value) => occurrencesOf(text, value).map((start) => ({ start, end: start + value.length })));
  const allowedPhones = new Set(allowlist.filter((value) => PHONE_LIKE.test(value)).map(phoneDigits));
  return (candidate) => {
    if (!isPersonalInContext(text, candidate)) return [];
    if (candidate.type === "phone" && allowedPhones.has(phoneDigits(candidate.value))) return [];
    if (candidate.type === "name" && overlapsAny(candidate, places)) return [];
    if (!overlapsAny(candidate, allowed)) return [candidate];
    if (candidate.type !== "name" && candidate.type !== "address") return [];
    return piecesOutside(candidate, allowed).filter((piece) => [...piece.value].length >= MIN_KNOWN_NAME_LENGTH);
  };
}

/** Counts spans by type, in PII_TYPES order, omitting types with no hit. */
export function summarizeSpans(spans: Pick<RedactionSpan, "type">[]): RedactionSummary[] {
  return mergeSummaries([spans.map((span) => ({ type: span.type, count: 1 }))]);
}

/** Adds several summaries together (e.g. one per chat message). */
export function mergeSummaries(summaries: RedactionSummary[][]): RedactionSummary[] {
  const counts = new Map<PiiType, number>();
  for (const summary of summaries) {
    for (const entry of summary) counts.set(entry.type, (counts.get(entry.type) ?? 0) + entry.count);
  }
  return PII_TYPES.flatMap((type) => {
    const count = counts.get(type) ?? 0;
    return count > 0 ? [{ type, count }] : [];
  });
}

/** Splits a full name like "นางสาวพิมพ์ชนก ใจดี" into its name parts without the title. */
export function namePartsOf(fullName: string): string[] {
  const withoutTitle = fullName.trim().replace(/^(?:นางสาว|นาง|นาย|น\.ส\.|ด\.ช\.|ด\.ญ\.|คุณ)\s*/, "");
  return withoutTitle.split(/\s+/).filter((part) => [...part].length >= MIN_KNOWN_NAME_LENGTH);
}
