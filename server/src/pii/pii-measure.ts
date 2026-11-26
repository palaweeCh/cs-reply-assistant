import type { PiiReport, PiiType } from "@cs/shared";
import type { Queryable } from "../db/pool.js";
import { roundTo } from "../rounding.js";
import { cleanInput } from "../text-input.js";
import { PII_TYPES, type RedactionSpan } from "./redact.js";

export type PiiDifficulty = "standard" | "hard";
const PII_DIFFICULTIES: readonly PiiDifficulty[] = ["standard", "hard"];

export interface PlantedPii {
  type: PiiType;
  value: string;
  /** Values planted to stress the redactor; absent means standard. */
  difficulty?: PiiDifficulty;
}

/** One chat as the measurement sees it: original texts, what the redactor did, and the planted truth. */
export interface MeasuredChat {
  originalTexts: string[];
  redactedTexts: string[];
  spans: RedactionSpan[];
  planted: PlantedPii[];
}

const RECALL_DECIMALS = 4;

/**
 * Compares the redactor's output with planted ground truth. The redactor cleans text first (Thai
 * digits → ASCII, invisible characters dropped), so planted values are compared in cleaned form. A planted value counts as removed when
 * it no longer appears in the redacted text (for names: none of its parts appears; for addresses: none
 * of its numbers either, so a half-redacted address with its house or postal code left is a miss). A redaction
 * span that overlaps no planted value is a false positive.
 */
export function measurePiiReport(chats: MeasuredChat[]): PiiReport {
  const planted = new Map<PiiType, number>(PII_TYPES.map((type) => [type, 0]));
  const removed = new Map<PiiType, number>(PII_TYPES.map((type) => [type, 0]));
  const plantedByDifficulty = new Map<PiiDifficulty, number>(PII_DIFFICULTIES.map((difficulty) => [difficulty, 0]));
  const removedByDifficulty = new Map<PiiDifficulty, number>(PII_DIFFICULTIES.map((difficulty) => [difficulty, 0]));
  let falsePositives = 0;

  for (const chat of chats) {
    const original = chat.originalTexts.join("\n");
    const redacted = chat.redactedTexts.join("\n");
    const uniquePlanted = dedupePlanted(chat.planted)
      .filter((pii) => original.includes(pii.value))
      .map((pii) => ({ ...pii, value: cleanInput(pii.value) }));
    for (const pii of uniquePlanted) {
      const difficulty = pii.difficulty ?? "standard";
      increment(planted, pii.type);
      increment(plantedByDifficulty, difficulty);
      if (!stillPresent(pii, redacted)) {
        increment(removed, pii.type);
        increment(removedByDifficulty, difficulty);
      }
    }
    falsePositives += chat.spans.filter((span) => !uniquePlanted.some((pii) => overlapsPlanted(span.value, pii))).length;
  }

  const plantedTotal = sum(planted);
  const removedTotal = sum(removed);
  return {
    chats_scanned: chats.length,
    pii_planted: plantedTotal,
    pii_removed: removedTotal,
    recall: plantedTotal === 0 ? 1 : roundTo(removedTotal / plantedTotal, RECALL_DECIMALS),
    by_type: PII_TYPES.map((type) => ({ type, planted: planted.get(type) ?? 0, removed: removed.get(type) ?? 0 })),
    by_difficulty: PII_DIFFICULTIES.map((difficulty) => ({
      difficulty,
      planted: plantedByDifficulty.get(difficulty) ?? 0,
      removed: removedByDifficulty.get(difficulty) ?? 0,
    })),
    false_positives: falsePositives,
  };
}

function dedupePlanted(planted: PlantedPii[]): PlantedPii[] {
  const seen = new Set<string>();
  return planted.filter((pii) => {
    const key = `${pii.type}\n${pii.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function namePartsOfPlanted(pii: PlantedPii): string[] {
  return pii.value.split(/\s+/).filter((part) => [...part].length >= 2);
}

/** House, room and postal numbers of an address ("12/3", "1203", "10400"): its most identifying pieces. */
function addressNumbersOfPlanted(pii: PlantedPii): string[] {
  return pii.value.split(/[\s,|]+/).filter((piece) => /\d/.test(piece) && piece.length >= 3);
}

function stillPresent(pii: PlantedPii, redacted: string): boolean {
  if (pii.type === "name") return namePartsOfPlanted(pii).some((part) => redacted.includes(part));
  if (pii.type === "address" && addressNumbersOfPlanted(pii).some((piece) => redacted.includes(piece))) return true;
  return redacted.includes(pii.value);
}

function overlapsPlanted(spanValue: string, pii: PlantedPii): boolean {
  if (spanValue.includes(pii.value) || pii.value.includes(spanValue)) return true;
  return pii.type === "name" && namePartsOfPlanted(pii).some((part) => spanValue.includes(part) || part.includes(spanValue));
}

function increment<Key>(counts: Map<Key, number>, key: Key): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function sum(counts: Map<PiiType, number>): number {
  return [...counts.values()].reduce((total, count) => total + count, 0);
}

export async function upsertPiiReport(queryable: Queryable, report: PiiReport): Promise<void> {
  await queryable.query(
    `INSERT INTO pii_report (id, report) VALUES (true, $1)
     ON CONFLICT (id) DO UPDATE SET report = EXCLUDED.report, created_at = now()`,
    [JSON.stringify(report)],
  );
}

export async function findPiiReport(queryable: Queryable): Promise<PiiReport | null> {
  const { rows } = await queryable.query<{ report: PiiReport }>("SELECT report FROM pii_report WHERE id = true");
  return rows[0]?.report ?? null;
}
