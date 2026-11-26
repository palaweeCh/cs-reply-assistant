import type { Company } from "../ingest/data-files.js";

/**
 * The reply a CS agent sends when there is no answer (status not_found, refusals included): it
 * buys time for the right team instead of guessing.
 */
export const NOT_FOUND_REPLY =
  "ขออภัยที่ยังให้คำตอบไม่ได้ทันทีนะคะ เรื่องนี้ขอตรวจสอบกับทีมที่ดูแลโดยตรงก่อน แล้วจะรีบแจ้งกลับโดยเร็วที่สุดค่ะ";

const NOT_FOUND_LEAD = "ไม่พบข้อมูลเรื่องนี้ในฐานความรู้ จึงไม่ตอบเพื่อไม่ให้ข้อมูลคลาดเคลื่อน";
const GENERIC_ESCALATION = "กรุณาสอบถามหัวหน้าทีม CS ก่อนตอบลูกค้า";

/** The CS-only note that goes with NOT_FOUND_REPLY, naming who to ask from company.json escalation. */
export function notFoundCsNote(company: Company | null): string {
  const contacts = company?.escalation ?? [];
  if (contacts.length === 0) return `${NOT_FOUND_LEAD} ${GENERIC_ESCALATION}`;
  const whoToAsk = contacts.map((entry) => `${entry.team} (${entry.contact})`).join(", ");
  return `${NOT_FOUND_LEAD} ควรสอบถามทีมที่ดูแลเรื่องนั้น: ${whoToAsk}`;
}
