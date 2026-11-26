import { describe, expect, it } from "vitest";
import { BRAND, SHOP_NAME } from "../../lib/brand";
import { FAQ, MANUAL, NOT_FOUND_CS_NOTE, PRODUCT_DOCS, SUGGESTED, answerQuestion } from "./knowledge";
import { MOCK_ORDERS, renderOrderSections, toOrderSummary } from "./orders";
import { COMPANY } from "./shopData";

// data/ is read by the tests only: the mock carries its own copy (shopData.ts), and these tests fail when
// that copy drifts. Fix a failure by running `npx --prefix server tsx web/scripts/mirror-shop-data.ts`.
const DATA = "../../../../data/";
const dataJson = import.meta.glob("../../../../data/*.json", { eager: true, import: "default" });
const manualFiles = import.meta.glob<string>("../../../../data/manual/*.md", { eager: true, query: "?raw", import: "default" });
const indexHtml = Object.values(import.meta.glob<string>("../../../index.html", { eager: true, query: "?raw", import: "default" }))[0]!;
const data = <T,>(name: string) => dataJson[`${DATA}${name}`] as T;

interface FaqEntry {
  id: string;
  question: string;
  answer: string;
}

interface ProductEntry {
  id: string;
  name: string;
  description: string;
}

/** Questions a CS agent asks about an order; every order must get a grounded reply to each. */
const ORDER_QUESTIONS = [
  "ของจะถึงเมื่อไหร่คะ",
  "ขอเลขพัสดุหน่อยค่ะ",
  "ต้องชำระภายในเมื่อไหร่คะ",
  "จ่ายเงินไปแล้ว ทำไมสถานะยังขึ้นรอชำระเงินคะ",
  "ขอยกเลิกคำสั่งซื้อได้ไหมคะ",
  "ขอเปลี่ยนที่อยู่จัดส่งได้ไหมคะ",
  "คืนสินค้าได้ถึงวันไหนคะ",
  "ได้ของแล้วแต่อยากเปลี่ยนไซซ์ค่ะ",
  "จะได้เงินคืนเมื่อไหร่คะ",
];

/** Out of the shop's knowledge on purpose (data/NOT_COVERED.md). */
const NOT_COVERED = ["ร้านมีหน้าร้านให้ไปรับของเองไหมคะ", "มีเครื่องซักผ้าขายไหมคะ", "ขอเบอร์คนส่งของหน่อย จะได้นัดเวลา"];

const INTERNAL_CONTACTS = COMPANY.escalation.map((entry) => entry.contact);

function expectCustomerReady(answer: string, context: string) {
  expect(answer, context).toMatch(/(ค่ะ|คะ)/);
  expect(answer, context).not.toMatch(/ดิฉัน|ผม|ฐานความรู้|#|›/);
  for (const contact of INTERNAL_CONTACTS) expect(answer, context).not.toContain(contact);
}

describe("mock data mirrors data/", () => {
  it("pins the suggested questions to data/suggested-questions.json", () => {
    expect(SUGGESTED).toEqual(data("suggested-questions.json"));
  });

  it("copies every FAQ entry word for word", () => {
    const faq = data<FaqEntry[]>("faq.json");
    expect(FAQ.map((d) => [d.source_ref, d.content])).toEqual(
      faq.map((entry) => [`faq:${entry.id}`, `คำถาม: ${entry.question}\nคำตอบ: ${entry.answer}`]),
    );
  });

  it("copies every manual section word for word", () => {
    const sections = Object.values(manualFiles).flatMap((markdown) => markdown.match(/^## .+$/gm) ?? []);
    expect(MANUAL).toHaveLength(sections.length);
    for (const doc of MANUAL) {
      const [, file, anchor] = /^manual:([a-z0-9-]+)#([a-z0-9-]+)$/.exec(doc.source_ref)!;
      const markdown = manualFiles[`${DATA}manual/${file}.md`]!;
      expect(markdown, doc.source_ref).toMatch(new RegExp(`^## .+\\{#${anchor}\\}`, "m"));
      expect(markdown, doc.source_ref).toContain(doc.content);
    }
  });

  it("copies every product", () => {
    const products = data<{ products: ProductEntry[] }>("products.json").products;
    expect(PRODUCT_DOCS.map((d) => d.source_ref)).toEqual(products.map((p) => `product:${p.id}`));
    products.forEach((product, i) => {
      expect(PRODUCT_DOCS[i]!.title.endsWith(` › ${product.name}`), product.id).toBe(true);
      expect(PRODUCT_DOCS[i]!.content, product.id).toContain(`รายละเอียด: ${product.description}`);
    });
  });

  it("copies data/orders.json as is, with totals that match the server's rendering", () => {
    expect(MOCK_ORDERS).toEqual(data("orders.json"));
    for (const order of MOCK_ORDERS) {
      const summary = renderOrderSections(order)[0]!.content;
      expect(summary, order.id).toContain(`ยอดรวมทั้งสิ้น: ${toOrderSummary(order).total_thb.toLocaleString("en-US")} บาท`);
    }
  });

  it("takes the shop name and the escalation contacts from data/company.json", () => {
    const company = data<{ product: string; escalation: unknown }>("company.json");
    expect(company.product.startsWith(`${SHOP_NAME} — `)).toBe(true);
    expect(COMPANY.escalation).toEqual(company.escalation);
    expect(indexHtml).toContain(`<title>${BRAND} · ${SHOP_NAME} (เดโม)</title>`);
  });
});

describe("mock answers", () => {
  it("answers every general suggestion from its own FAQ entry, every quote verified", () => {
    for (const question of SUGGESTED.general ?? []) {
      const result = answerQuestion(null, question, []);
      expect(result.status, question).toBe("answered");
      const ownFaq = FAQ.find((d) => d.content.startsWith(`คำถาม: ${question}\n`));
      expect(result.sources.map((s) => s.source_ref), question).toContain(ownFaq?.source_ref);
      for (const source of result.sources) {
        expect(source.verified, `${question} → ${source.source_ref}: ${source.quote}`).toBe(true);
        expect(source.order_id).toBeNull();
      }
      expectCustomerReady(result.answer, question);
    }
  });

  it("answers order questions from the chosen order only, every quote verified", () => {
    for (const order of MOCK_ORDERS) {
      for (const question of ORDER_QUESTIONS) {
        const context = `${order.id}: ${question}`;
        const result = answerQuestion(order.id, question, []);
        expect(result.status, context).toBe("answered");
        expect(result.cs_note).toBeNull();
        expect(result.sources.some((s) => s.order_id === order.id), context).toBe(true);
        for (const source of result.sources) {
          expect(source.verified, `${context} → ${source.source_ref}: ${source.quote}`).toBe(true);
          expect(source.order_id === null || source.order_id === order.id, `${context} → ${source.source_ref}`).toBe(true);
        }
        // Nothing of another order reaches the reply: not its number, not its tracking number.
        for (const other of MOCK_ORDERS.filter((o) => o.id !== order.id)) {
          expect(result.answer, context).not.toContain(other.id);
          if (other.shipping.tracking_no) expect(result.answer, context).not.toContain(other.shipping.tracking_no);
        }
        expectCustomerReady(result.answer, context);
      }
    }
  });

  it("states the chosen order's own facts", () => {
    const shipped = answerQuestion("BT2610-0142", "ของจะถึงเมื่อไหร่คะ", []);
    expect(shipped.answer).toContain("เลขพัสดุ SW204817395TH ค่ะ");
    expect(shipped.sources.map((s) => s.source_ref)).toContain("order:BT2610-0142#shipping");

    const unpaid = answerQuestion("BT2610-0187", "ต้องชำระภายในเมื่อไหร่คะ", []);
    expect(unpaid.answer).toContain("คำสั่งซื้อ BT2610-0187 ยังรอชำระเงินอยู่ค่ะ รบกวนชำระภายใน 29 ต.ค. 2569 เวลา 10:15 น.");

    const delivered = answerQuestion("BT2610-0118", "คืนสินค้าได้ถึงวันไหนคะ", []);
    expect(delivered.answer).toContain("จึงขอคืนสินค้าเพราะเปลี่ยนใจได้ถึง 2 พ.ย. 2569 ค่ะ");

    const cancelled = answerQuestion("BT2610-0145", "จะได้เงินคืนเมื่อไหร่คะ", []);
    expect(cancelled.answer).toContain("ร้านคืนเงิน 1,190 บาทแล้วเมื่อ 27 ต.ค. 2569 เวลา 11:00 น. ค่ะ");
  });

  it("cites an approved chat only once it is approved", () => {
    const question = "โอนเงินแล้วสถานะยังขึ้นรอชำระเงินค่ะ";
    expect(answerQuestion(null, question, []).sources.map((s) => s.source_type)).not.toContain("chat");
    const chat = {
      source_ref: "chat:chat-0004",
      source_type: "chat" as const,
      order_id: null,
      title: "จากแชท › โอนเงินแล้วสถานะยังขึ้นรอชำระเงิน",
      content: "คำถาม: โอนเงินแล้วสถานะยังขึ้นรอชำระเงิน\nคำตอบ: ร้านตรวจสลิปภายใน 1 ชั่วโมงในช่วง 09:00–21:00 น.",
    };
    const sources = answerQuestion(null, question, [chat]).sources;
    expect(sources.find((s) => s.source_type === "chat")?.verified).toBe(true);
  });

  it("keeps exactly one paraphrased quote, to show how an unverified citation looks", () => {
    const result = answerQuestion(null, "เสื้อไซซ์ M รอบอกกี่นิ้วคะ", []);
    expect(result.sources.map((s) => s.verified)).toEqual([true, false]);
  });

  it("renders the order sections the server sends", () => {
    const sections = renderOrderSections(MOCK_ORDERS.find((o) => o.id === "BT2610-0142")!);
    expect(sections.map((s) => s.section_id)).toEqual(["summary", "items", "payment", "shipping", "timeline", "notes"]);
    expect(sections[0]!.source_ref).toBe("order:BT2610-0142#summary");
    expect(sections[3]!.title).toBe("คำสั่งซื้อ BT2610-0142 › การจัดส่ง");
  });

  it("returns not_found, with a note naming who to ask, for what the shop does not cover", () => {
    for (const question of NOT_COVERED) {
      const result = answerQuestion(null, question, []);
      expect(result.status, question).toBe("not_found");
      expect(result.cs_note).toBe(NOT_FOUND_CS_NOTE);
    }
    expect(NOT_FOUND_CS_NOTE).toContain("ทีมการเงินและคืนเงิน (finance@baitoey.example)");
  });
});
