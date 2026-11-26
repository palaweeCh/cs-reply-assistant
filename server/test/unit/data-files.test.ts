import { describe, expect, it } from "vitest";
import { loadCompanyWithAllowlist, publishedContacts, shopNamesIn } from "../../src/ingest/data-files.js";
import { redact } from "../../src/pii/redact.js";
import { FIXTURE_DATA_DIR } from "../helpers/test-config.js";

describe("publishedContacts", () => {
  const policy = "โอนเงินเข้าบัญชีร้าน ธนาคารรวมใจ เลขที่บัญชี 012-3-45678-9 หรือโทร 02-000-0456 อีเมล shop@baansabai.example";
  const returnAddress = "ส่งสินค้าคืนมาที่ 88/8 หมู่ 2 ต.บางพูด อ.ปากเกร็ด จ.นนทบุรี 11120 ค่ะ";

  it("collects the shop's own phone, email, bank account and address printed in its documents", () => {
    expect(publishedContacts([policy, returnAddress]).sort()).toEqual([
      "012-3-45678-9",
      "02-000-0456",
      "88/8 หมู่ 2 ต.บางพูด อ.ปากเกร็ด จ.นนทบุรี 11120",
      "shop@baansabai.example",
    ]);
  });

  it("keeps the shop's return address in a shopper's message but removes the shopper's own", () => {
    const allowlist = publishedContacts([returnAddress]);
    expect(
      redact("ส่งคืนไปที่ 88/8 หมู่ 2 ต.บางพูด อ.ปากเกร็ด จ.นนทบุรี 11120 แล้วค่ะ ที่อยู่ฉันคือ 99/12 หมู่ 4 ต.บางพูด อ.ปากเกร็ด จ.นนทบุรี 11120", { allowlist }).text,
    ).toBe("ส่งคืนไปที่ 88/8 หมู่ 2 ต.บางพูด อ.ปากเกร็ด จ.นนทบุรี 11120 แล้วค่ะ ที่อยู่ฉันคือ [ที่อยู่]");
  });

  it("keeps them when a shopper repeats them, but still removes the shopper's own account", () => {
    const allowlist = publishedContacts([policy]);
    expect(redact("โอนเข้าบัญชี 012-3-45678-9 แล้วค่ะ คืนเงินเข้าบัญชี 123-4-56789-0 ได้ไหมคะ", { allowlist }).text).toBe(
      "โอนเข้าบัญชี 012-3-45678-9 แล้วค่ะ คืนเงินเข้าบัญชี [เลขบัญชี] ได้ไหมคะ",
    );
  });
});

describe("shopNamesIn", () => {
  const company = {
    name: "บริษัท ใบเตย ไลฟ์สไตล์ จำกัด",
    product: "ใบเตยช็อป — ของใช้ดี ๆ สำหรับบ้านและชีวิตประจำวัน",
    product_en: "BaiToey Shop",
    channels: [{ name: "ใบเตยช็อป Official", type: "line" }, "ใบเตยช็อป มาร์เก็ต"],
    escalation: [],
  };

  it("collects the company, shop, English and channel names, without the registered form or the tagline", () => {
    expect(shopNamesIn(company)).toEqual([
      "บริษัท ใบเตย ไลฟ์สไตล์ จำกัด",
      "ใบเตย ไลฟ์สไตล์",
      "ใบเตยช็อป",
      "ใบเตยช็อป",
      "BaiToey Shop",
      "BaiToey Shop",
      "ใบเตยช็อป Official",
      "ใบเตยช็อป มาร์เก็ต",
    ]);
  });

  it("keeps the shop's names in quotes and after a title, but still removes a shopper's real name", () => {
    const allowlist = shopNamesIn(company);
    const message = 'ฝากถึง "ใบเตยช็อป" ด้วยค่ะ พี่"ใบเตยช็อป Official"ตอบช้า Khun BaiToey Shop ช่วยดูหน่อย ลูกค้าชื่อ "ใบเตย" แจ้งมาค่ะ';
    expect(redact(message, { allowlist }).text).toBe(
      'ฝากถึง "ใบเตยช็อป" ด้วยค่ะ พี่"ใบเตยช็อป Official"ตอบช้า Khun BaiToey Shop ช่วยดูหน่อย ลูกค้าชื่อ "[ชื่อ]" แจ้งมาค่ะ',
    );
    expect(redact('ฝากถึง "สมศรี" ด้วยค่ะ', { allowlist }).text).toBe('ฝากถึง "[ชื่อ]" ด้วยค่ะ');
  });

  it("never allowlists a name short enough to be a person's nickname", () => {
    expect(shopNamesIn({ name: "ใบเตย", product: "น้ำหวาน" })).toEqual([]);
  });
});

describe("loadCompanyWithAllowlist", () => {
  it("allowlists the shop's contacts, its names and its catalog's brand lines", async () => {
    const { allowlist } = await loadCompanyWithAllowlist(FIXTURE_DATA_DIR);
    expect(allowlist).toEqual(
      expect.arrayContaining([
        "finance@baansabaidee.example",
        "02-000-0456",
        "ร้านบ้านสบายดี",
        "บริษัท บ้านสบายดี เทรดดิ้ง จำกัด (บริษัทสมมติ)",
        "บ้านสบายดี เทรดดิ้ง จำกัด (บริษัทสมมติ)",
        "บ้านสบายดีคิทเช่น",
        "บ้านสบายดีสลีป",
      ]),
    );
  });
});
