import { describe, expect, it } from "vitest";
import {
  CHUNK_OVERLAP_CHARS,
  MAX_WHOLE_SECTION_CHARS,
  TARGET_CHUNK_CHARS,
  chunkDocument,
} from "../../src/ingest/chunker.js";

const TITLE = "คู่มือ › การลา › ลาป่วย";

function paragraph(seed: string, sentences: number): string {
  return Array.from({ length: sentences }, (_, index) => `${seed}ประโยคที่${index + 1}มีรายละเอียดเรื่องการลาของพนักงาน`).join(" ");
}

describe("chunkDocument", () => {
  it("keeps a short section whole, prefixed with its title", () => {
    expect(chunkDocument(TITLE, "  ลาป่วยได้ 30 วันต่อปี  ")).toEqual([`${TITLE}\nลาป่วยได้ 30 วันต่อปี`]);
  });

  it("keeps a section of exactly the whole-section limit in one chunk", () => {
    const body = "ก".repeat(MAX_WHOLE_SECTION_CHARS);
    expect(chunkDocument(TITLE, body)).toHaveLength(1);
  });

  it("splits a long section on paragraph boundaries with every chunk self-describing", () => {
    const paragraphs = [paragraph("ก", 8), paragraph("ข", 8), paragraph("ค", 8)];
    const body = paragraphs.join("\n\n");
    const chunks = chunkDocument(TITLE, body);

    expect(body.length).toBeGreaterThan(MAX_WHOLE_SECTION_CHARS);
    expect(chunks.length).toBe(3);
    for (const chunk of chunks) {
      expect(chunk.startsWith(`${TITLE}\n`)).toBe(true);
      expect(chunk.length - TITLE.length - 1).toBeLessThanOrEqual(TARGET_CHUNK_CHARS + CHUNK_OVERLAP_CHARS + 1);
    }
    expect(chunks[0]).toBe(`${TITLE}\n${paragraphs[0]}`);
  });

  it("repeats the end of the previous chunk at the start of the next one", () => {
    const paragraphs = [paragraph("ก", 8), paragraph("ข", 8), paragraph("ค", 8)];
    const [first, second] = chunkDocument(TITLE, paragraphs.join("\n\n"));
    const secondBody = (second ?? "").slice(TITLE.length + 1);
    const overlap = secondBody.slice(0, secondBody.indexOf(` ${paragraphs[1]}`));

    expect(overlap.length).toBeGreaterThan(0);
    expect(overlap.length).toBeLessThanOrEqual(CHUNK_OVERLAP_CHARS);
    expect(first?.endsWith(overlap)).toBe(true);
    expect(secondBody.endsWith(paragraphs[1] ?? "")).toBe(true);
  });

  it("cuts a very long paragraph between phrases, never losing text", () => {
    const body = paragraph("ง", 40);
    const chunks = chunkDocument(TITLE, body);
    const words = body.split(" ");
    const joined = chunks.map((chunk) => chunk.slice(TITLE.length + 1)).join(" ");

    expect(chunks.length).toBeGreaterThan(2);
    for (const word of words) expect(joined).toContain(word);
  });
});
