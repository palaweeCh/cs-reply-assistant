// The shop's shared knowledge for mock mode: policies (manual), products and FAQ mirrored from data/
// (shopData.ts). Approved chat Q&A joins them at run time (admin.ts). Every fact here is fictional.
import { COMPANY, FAQ_DOCS, MANUAL_DOCS, PRODUCT_DOCS as PRODUCTS, SUGGESTED_QUESTIONS } from "./shopData";
import type { KnowledgeDoc } from "./shopTypes";

export type { KnowledgeDoc } from "./shopTypes";

export const POLICIES: KnowledgeDoc[] = MANUAL_DOCS;
export const FAQ: KnowledgeDoc[] = FAQ_DOCS;
export const PRODUCT_DOCS: KnowledgeDoc[] = PRODUCTS;

/** Suggested questions keyed like data/suggested-questions.json: "general", or an order id. */
export const SUGGESTED: Record<string, string[]> = SUGGESTED_QUESTIONS;

/** not_found: the holding reply the agent may send, word for word as the server sends it. */
export const NOT_FOUND_REPLY =
  "ขออภัยที่ยังให้คำตอบไม่ได้ทันทีนะคะ เรื่องนี้ขอตรวจสอบกับทีมที่ดูแลโดยตรงก่อน แล้วจะรีบแจ้งกลับโดยเร็วที่สุดค่ะ";

/** The CS-only note that goes with it, naming who to ask from company.json (as the server builds it). */
export const NOT_FOUND_CS_NOTE = `ไม่พบข้อมูลเรื่องนี้ในฐานความรู้ จึงไม่ตอบเพื่อไม่ให้ข้อมูลคลาดเคลื่อน ควรสอบถามทีมที่ดูแลเรื่องนั้น: ${COMPANY.escalation
  .map((entry) => `${entry.team} (${entry.contact})`)
  .join(", ")}`;
