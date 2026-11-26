import type { RedactionSummary } from "@cs/shared";
import { PII_LABEL } from "./labels";

/** "ระบบลบข้อมูลส่วนตัว 1 รายการ (เบอร์โทร) ออกก่อนประมวลผล" */
export function describeRedactions(redactions: RedactionSummary[]): string | null {
  const present = redactions.filter((r) => r.count > 0);
  if (present.length === 0) return null;
  const total = present.reduce((sum, r) => sum + r.count, 0);
  const kinds =
    present.length === 1
      ? PII_LABEL[present[0]!.type]
      : present.map((r) => `${PII_LABEL[r.type]} ${r.count}`).join(", ");
  return `ระบบลบข้อมูลส่วนตัว ${total} รายการ (${kinds}) ออกก่อนประมวลผล`;
}
