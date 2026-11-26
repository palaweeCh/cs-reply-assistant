import { describe, expect, it } from "vitest";
import { measurePiiReport, type PlantedPii } from "../../src/pii/pii-measure.js";
import { redact } from "../../src/pii/redact.js";

function measured(texts: string[], planted: PlantedPii[], knownNames: string[] = []) {
  const results = texts.map((text) => redact(text, { knownNames }));
  return {
    originalTexts: texts,
    redactedTexts: results.map((result) => result.text),
    spans: results.flatMap((result) => result.spans),
    planted,
  };
}

describe("measurePiiReport", () => {
  it("counts planted values removed, recall by type and false positives", () => {
    const report = measurePiiReport([
      measured(["นายธนา มั่นคง โทร 081-234-5678"], [
        { type: "name", value: "ธนา มั่นคง" },
        { type: "phone", value: "081-234-5678" },
      ]),
      // The bare first name is not caught without a title or a known name: one miss.
      measured(["ดิฉันอรทัยแจ้งว่า"], [{ type: "name", value: "อรทัย", difficulty: "hard" }]),
      // A name the data did not plant: one false positive.
      measured(["ติดต่อคุณวรรณาได้"], []),
    ]);
    expect(report).toEqual({
      chats_scanned: 3,
      pii_planted: 3,
      pii_removed: 2,
      recall: 0.6667,
      by_type: [
        { type: "name", planted: 2, removed: 1 },
        { type: "phone", planted: 1, removed: 1 },
        { type: "national_id", planted: 0, removed: 0 },
        { type: "email", planted: 0, removed: 0 },
        { type: "bank_account", planted: 0, removed: 0 },
        { type: "address", planted: 0, removed: 0 },
      ],
      by_difficulty: [
        { difficulty: "standard", planted: 2, removed: 2 },
        { difficulty: "hard", planted: 1, removed: 0 },
      ],
      false_positives: 1,
    });
  });

  it("does not count a planted value that never appears in the text", () => {
    const report = measurePiiReport([measured(["ไม่มีข้อมูลส่วนตัว"], [{ type: "email", value: "x@example.com" }])]);
    expect(report.pii_planted).toBe(0);
    expect(report.recall).toBe(1);
  });
});

describe("measurePiiReport with cleaned text", () => {
  it("matches a planted value written in Thai digits against the cleaned redaction", () => {
    const report = measurePiiReport([measured(["โทร ๐๘๙-๓๙๖-๔๑๐๐"], [{ type: "phone", value: "๐๘๙-๓๙๖-๔๑๐๐", difficulty: "hard" }])]);
    expect(report.pii_removed).toBe(1);
    expect(report.false_positives).toBe(0);
  });
});
