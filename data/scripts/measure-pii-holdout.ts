// Blind measurement of the server's PII redactor on a holdout file in data/pii-holdout/: short Thai
// CS-style sentences with planted personal data, plus decoy sentences that only look like personal data.
// A holdout's values never appear in data/chats/chats.json or in any other holdout file, so tuning the
// redactor on one set does not leak into the score of another.
//
// Usage (from the repo root):
//   npx --prefix server tsx data/scripts/measure-pii-holdout.ts [--file cases-v2.json] [--validate-only] [--no-reuse-check]
// --file is resolved against data/pii-holdout/ (default cases.json). --validate-only checks the file and
// prints its counts without loading the redactor. --no-reuse-check skips reading the chats and the other
// holdout files, so re-measuring an old set while a new blind set is being written never reads the new one.
// Exits 1 only when the holdout file itself is invalid (ids, verbatim values, checksums, .example emails);
// a value shared with another file is a warning, and a low score is a result, not an error.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { RedactionSpan } from "../../server/src/pii/redact.ts";

type PiiType = "name" | "phone" | "national_id" | "email" | "bank_account" | "address";
interface Planted {
  type: PiiType;
  value: string;
  difficulty?: "hard";
}
interface HoldoutCase {
  id: string;
  text: string;
  pii: Planted[];
}

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOLDOUT_DIR = join(DATA_DIR, "pii-holdout");
const TYPES: PiiType[] = ["name", "phone", "national_id", "email", "bank_account", "address"];
const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";

const args = process.argv.slice(2);
const fileArg = args.includes("--file") ? args[args.indexOf("--file") + 1] : "cases.json";
if (!fileArg || fileArg.startsWith("--")) {
  console.error("usage: measure-pii-holdout.ts [--file <holdout file>] [--validate-only]");
  process.exit(1);
}
const validateOnly = args.includes("--validate-only");
const reuseCheck = !args.includes("--no-reuse-check");
const holdoutPath = resolve(HOLDOUT_DIR, fileArg);
const holdoutLabel = `data/pii-holdout/${basename(holdoutPath)}`;

const cases: HoldoutCase[] = JSON.parse(readFileSync(holdoutPath, "utf8"));
const chatsPath = join(DATA_DIR, "chats", "chats.json");
// Text a holdout's values must not come from: the chats (when generated) and every other holdout file.
const otherSources = reuseCheck
  ? [
      ...(existsSync(chatsPath) ? [{ label: "data/chats/chats.json", text: readFileSync(chatsPath, "utf8") }] : []),
      ...readdirSync(HOLDOUT_DIR)
        .filter((f) => f.endsWith(".json") && f !== basename(holdoutPath))
        .map((f) => ({ label: `data/pii-holdout/${f}`, text: readFileSync(join(HOLDOUT_DIR, f), "utf8") })),
    ]
  : [];
// ---------- validate the holdout file ----------

function validNationalId(value: string): boolean {
  const digits = [...value.normalize("NFKC")].map((ch) => (THAI_DIGITS.includes(ch) ? String(THAI_DIGITS.indexOf(ch)) : ch)).join("").replace(/\D/g, "");
  if (digits.length !== 13) return false;
  const sum = [...digits.slice(0, 12)].reduce((total, d, i) => total + Number(d) * (13 - i), 0);
  return (11 - (sum % 11)) % 10 === Number(digits[12]);
}

// Problems in this file are errors. A value that also appears in the chats or another holdout file is
// only a warning: it weakens blindness but must never stop an already-recorded set from being measured.
const problems: string[] = [];
const reuse: string[] = [];
const ids = new Set<string>();
for (const c of cases) {
  if (!/^(pii|decoy)-\d{3}$/.test(c.id)) problems.push(`${c.id}: id must look like pii-001 or decoy-001`);
  if (ids.has(c.id)) problems.push(`${c.id}: duplicate id`);
  ids.add(c.id);
  if (typeof c.text !== "string" || c.text.trim() === "") problems.push(`${c.id}: empty text`);
  if (!Array.isArray(c.pii)) problems.push(`${c.id}: pii must be an array`);
  if (c.id.startsWith("decoy-") && c.pii.length > 0) problems.push(`${c.id}: decoys carry no pii`);
  if (c.id.startsWith("pii-") && c.pii.length === 0) problems.push(`${c.id}: pii case without planted values`);
  for (const p of c.pii) {
    if (!TYPES.includes(p.type)) problems.push(`${c.id}: unknown type ${p.type}`);
    if (p.difficulty !== undefined && p.difficulty !== "hard") problems.push(`${c.id}: difficulty must be "hard" when present`);
    if (!c.text.includes(p.value)) problems.push(`${c.id}: "${p.value}" does not appear verbatim in the text`);
    for (const source of otherSources) if (source.text.includes(p.value)) reuse.push(`${c.id}: "${p.value}" also appears in ${source.label}`);
    if (p.type === "national_id" && !validNationalId(p.value)) problems.push(`${c.id}: national id "${p.value}" fails the checksum`);
    // Obfuscated addresses ("name at mail dot example", "ดอท", "mail . example", full-width "．example")
    // still have to use the reserved .example domain.
    const domain = p.value
      .normalize("NFKC")
      .toLowerCase()
      .replace(/\s*(?:\(dot\)|\[dot\]|\sdot\s|ดอท)\s*/g, ".")
      .replace(/\s*\.\s*/g, ".");
    if (p.type === "email" && !domain.endsWith(".example")) problems.push(`${c.id}: email "${p.value}" must end in .example`);
  }
}
for (const warning of reuse) console.error(`WARN reused value ${warning}`);
if (problems.length > 0) {
  for (const problem of problems) console.error(`INVALID ${problem}`);
  process.exit(1);
}

if (validateOnly) {
  const values = cases.flatMap((c) => c.pii);
  const count = (key: (p: Planted) => string) =>
    Object.entries(values.reduce<Record<string, number>>((m, p) => ((m[key(p)] = (m[key(p)] ?? 0) + 1), m), {}))
      .map(([k, n]) => `${k} ${n}`)
      .join(", ");
  console.log(`${holdoutLabel}: valid`);
  console.log(`cases: ${cases.length} (${cases.filter((c) => c.pii.length > 0).length} with personal data, ${cases.filter((c) => c.pii.length === 0).length} decoys); planted values: ${values.length}`);
  console.log(`by type: ${count((p) => p.type)}`);
  console.log(`by difficulty: ${count((p) => p.difficulty ?? "standard")}`);
  process.exit(0);
}

// ---------- measure ----------

const { redact } = await import("../../server/src/pii/redact.ts");

// Same options as the seed script: the shop's allowlist (its contacts, published phone/email/bank
// account/address and its own names); no customer-name hints, so this measures the general rules only.
// While data/ is being rewritten and cannot be loaded, the escalation contacts in company.json are used.
async function seedAllowlist(): Promise<{ allowlist: string[]; source: string }> {
  try {
    const { loadCompanyWithAllowlist } = await import("../../server/src/ingest/data-files.ts");
    return { allowlist: (await loadCompanyWithAllowlist(DATA_DIR)).allowlist, source: "the seed's allowlist" };
  } catch (error) {
    const companyPath = join(DATA_DIR, "company.json");
    const company = existsSync(companyPath) ? JSON.parse(readFileSync(companyPath, "utf8")) : { escalation: [] };
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
    return {
      allowlist: company.escalation.map((entry: { contact: string }) => entry.contact),
      source: `company escalation contacts only (the seed's allowlist did not load: ${reason})`,
    };
  }
}
const { allowlist, source: allowlistSource } = await seedAllowlist();

const occurrences = (text: string, value: string): number[] => {
  const starts: number[] = [];
  for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + 1)) starts.push(i);
  return starts;
};
const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;
const clip = (text: string, max = 90) => (text.length > max ? `${text.slice(0, max)}…` : text);

type Status = "removed" | "partial" | "missed";
interface Outcome {
  caseId: string;
  planted: Planted;
  status: Status;
  /** Characters of the value's occurrences covered by a redaction span, out of all of them. */
  coveredChars: number;
  totalChars: number;
  redactedAs: PiiType[];
  text: string;
  redacted: string;
}

const outcomes: Outcome[] = [];
const falsePositives: { caseId: string; span: RedactionSpan; text: string; decoy: boolean }[] = [];

for (const c of cases) {
  const result = redact(c.text, { allowlist });
  const covered = new Array<boolean>(c.text.length).fill(false);
  for (const span of result.spans) for (let i = span.start; i < span.end; i++) covered[i] = true;
  const plantedRanges = c.pii.flatMap((p) => occurrences(c.text, p.value).map((start) => ({ start, end: start + p.value.length })));

  for (const p of c.pii) {
    const ranges = occurrences(c.text, p.value).map((start) => ({ start, end: start + p.value.length }));
    const chars = ranges.flatMap((r) => covered.slice(r.start, r.end));
    const status: Status = chars.every(Boolean) ? "removed" : chars.some(Boolean) ? "partial" : "missed";
    const redactedAs = [...new Set(result.spans.filter((s) => ranges.some((r) => overlaps(s, r))).map((s) => s.type as PiiType))];
    const coveredChars = chars.filter(Boolean).length;
    outcomes.push({ caseId: c.id, planted: p, status, coveredChars, totalChars: chars.length, redactedAs, text: c.text, redacted: result.text });
  }
  for (const span of result.spans) {
    if (!plantedRanges.some((r) => overlaps(span, r))) falsePositives.push({ caseId: c.id, span, text: c.text, decoy: c.pii.length === 0 });
  }
}

const recall = (subset: Outcome[]) => {
  const removed = subset.filter((o) => o.status === "removed").length;
  return subset.length === 0 ? "n/a" : `${(removed / subset.length).toFixed(4)} (${removed}/${subset.length})`;
};
const coverage = (subset: Outcome[]) => {
  const covered = subset.reduce((total, o) => total + o.coveredChars, 0);
  const all = subset.reduce((total, o) => total + o.totalChars, 0);
  return all === 0 ? "n/a" : `${(covered / all).toFixed(4)} (${covered}/${all} chars)`;
};
const difficultyOf = (o: Outcome) => o.planted.difficulty ?? "standard";
const decoyCases = cases.filter((c) => c.pii.length === 0);
const decoyFps = falsePositives.filter((fp) => fp.decoy);

console.log(`PII holdout: ${holdoutLabel} against server/src/pii/redact.ts`);
console.log(`redact() options: allowlist = ${allowlistSource}, ${allowlist.length} entries; no knownNames, so rules only`);
console.log(`cases: ${cases.length} (${cases.length - decoyCases.length} with personal data, ${decoyCases.length} decoys); planted values: ${outcomes.length}`);
console.log("");
console.log("Definitions");
console.log("  removed         every occurrence of the planted value is fully covered by redaction spans");
console.log("  partial         some characters of the value are covered, not all (counts as not removed)");
console.log("  recall          removed / planted");
console.log("  false positive  a redaction span that overlaps no planted value; every span in a decoy sentence is one");
console.log("  coverage        planted characters covered by a redaction span / all planted characters (shows near-misses)");
console.log("");
console.log("Recall");
console.log(`  overall        ${recall(outcomes)}`);
for (const type of TYPES) console.log(`  ${type.padEnd(14)} ${recall(outcomes.filter((o) => o.planted.type === type))}`);
for (const difficulty of ["standard", "hard"]) console.log(`  ${difficulty.padEnd(14)} ${recall(outcomes.filter((o) => difficultyOf(o) === difficulty))}`);
console.log("  by type and difficulty (standard | hard)");
for (const type of TYPES) {
  const ofType = outcomes.filter((o) => o.planted.type === type);
  console.log(`    ${type.padEnd(12)} ${recall(ofType.filter((o) => difficultyOf(o) === "standard")).padEnd(18)} | ${recall(ofType.filter((o) => difficultyOf(o) === "hard"))}`);
}
console.log("");
console.log("Character coverage");
console.log(`  overall        ${coverage(outcomes)}`);
for (const type of TYPES) console.log(`  ${type.padEnd(14)} ${coverage(outcomes.filter((o) => o.planted.type === type))}`);
console.log("");
console.log(`False positives: ${falsePositives.length} span(s)`);
console.log(`  in decoy sentences            ${decoyFps.length} span(s) in ${new Set(decoyFps.map((fp) => fp.caseId)).size} of ${decoyCases.length} sentences`);
console.log(`  in personal-data sentences    ${falsePositives.length - decoyFps.length} span(s) covering no planted value`);

const notRemoved = outcomes.filter((o) => o.status !== "removed");
console.log("");
console.log(`Misses (${notRemoved.length})`);
for (const o of notRemoved) {
  const partOf = o.status === "partial" ? ` ${o.coveredChars}/${o.totalChars} chars` : "";
  console.log(`  ${o.caseId} ${o.planted.type}/${difficultyOf(o)} "${o.planted.value}" [${o.status}${partOf}]`);
  console.log(`      text:     ${clip(o.text)}`);
  console.log(`      redacted: ${clip(o.redacted)}`);
}
console.log("");
console.log(`False positives (${falsePositives.length})`);
for (const fp of falsePositives) console.log(`  ${fp.caseId} ${fp.span.type} "${fp.span.value}"  in: ${clip(fp.text)}`);

const retyped = outcomes.filter((o) => o.status === "removed" && !o.redactedAs.includes(o.planted.type));
if (retyped.length > 0) {
  console.log("");
  console.log(`Removed, but under another type (${retyped.length}; counted as removed)`);
  for (const o of retyped) console.log(`  ${o.caseId} ${o.planted.type} "${o.planted.value}" → ${o.redactedAs.join(", ")}`);
}
