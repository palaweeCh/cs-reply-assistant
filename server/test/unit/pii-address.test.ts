import { describe, expect, it } from "vitest";
import { pickNonOverlapping, toCandidate } from "../../src/pii/candidates.js";
import { measurePiiReport } from "../../src/pii/pii-measure.js";
import { redact, withoutPlaceholders } from "../../src/pii/redact.js";

const redacted = (text: string) => redact(text).text;
const addressValues = (text: string) => redact(text).spans.filter((span) => span.type === "address").map((span) => span.value);

describe("address — a whole Thai address is one span", () => {
  it("covers house number to postal code and keeps the leading label", () => {
    const result = redact("ส่งที่ 99/12 ม.4 ต.บางพูด อ.ปากเกร็ด จ.นนทบุรี 11120 ค่ะ");
    expect(result.text).toBe("ส่งที่ [ที่อยู่] ค่ะ");
    expect(result.spans.map((span) => span.value)).toEqual(["99/12 ม.4 ต.บางพูด อ.ปากเกร็ด จ.นนทบุรี 11120"]);
    expect(result.summary).toEqual([{ type: "address", count: 1 }]);
  });

  it.each([
    ["no spaces between parts", "ตำบลบางพูดอำเภอปากเกร็ดจังหวัดนนทบุรี 11120", "[ที่อยู่]"],
    ["abbreviations glued together", "ม.4ต.บางพูดอ.ปากเกร็ดจ.นนทบุรี11120", "[ที่อยู่]"],
    ["unlabelled words between parts", "99/12 ลาดพร้าว 101 ลาดยาว จตุจักร กทม 10900", "[ที่อยู่]"],
    ["Thai digits", "๙๙/๑๒ หมู่ ๔ ตำบลบางพูด อำเภอปากเกร็ด นนทบุรี ๑๑๑๒๐", "[ที่อยู่]"],
    ["line breaks", "ที่อยู่: 12/3 ซ.รามอินทรา 40\nแขวงนวลจันทร์ เขตบึงกุ่ม กทม 10230", "ที่อยู่: [ที่อยู่]"],
    ["pipes", "12/3 | ซ.อารีย์ 2 | พญาไท | กทม 10400", "[ที่อยู่]"],
    ["a soi with แยก", "ซ.ลาดพร้าว 71 แยก 12 ถ.ลาดพร้าว", "[ที่อยู่]"],
    ["a hyphenated road and a kilometre mark", "ถนนบางนา-ตราด กม.5 ต.บางแก้ว อ.บางพลี สมุทรปราการ 10540", "[ที่อยู่]"],
    ["a rural village after หมู่", "เลขที่ 9 หมู่ 3 บ้านหนองแวง ต.ในเมือง อ.เมือง จ.ขอนแก่น 40000", "เลขที่ [ที่อยู่]"],
  ])("%s", (_label, text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it("covers two addresses in one sentence", () => {
    expect(redacted("ย้ายจาก 12/3 ซ.อารีย์ ไป 45 ถนนพหลโยธิน ค่ะ")).toBe("ย้ายจาก [ที่อยู่] ค่ะ");
  });
});

describe("address — span boundaries", () => {
  it.each([
    ["บ้านเลขที่ as a leading label", "บ้านเลขที่ 45 ซอยรามคำแหง 24 ครับ", "บ้านเลขที่ [ที่อยู่] ครับ"],
    ["ที่อยู่: then บ้านเลขที่", "ที่อยู่: บ้านเลขที่ 12 ซ.วัดด่าน 3 ค่ะ", "ที่อยู่: บ้านเลขที่ [ที่อยู่] ค่ะ"],
    ["ที่บ้าน", "ที่บ้าน 7/7 หมู่ 2 ต.หนองหาร", "ที่บ้าน [ที่อยู่]"],
    ["Addr:", "Addr: 5/5 Moo 1, Tambon Suthep, Mueang Chiang Mai, Chiang Mai 50200", "Addr: [ที่อยู่]"],
    ["a country after the postal code", "ส่งที่ 12/3 ซ.อารีย์ 2 กรุงเทพฯ 10400 ประเทศไทย ค่ะ", "ส่งที่ [ที่อยู่] ประเทศไทย ค่ะ"],
    ["a name and a phone around it", "ผู้รับ คุณสมหญิง ใจดี 12/3 ซ.อารีย์ ถ.พหลโยธิน กทม. 10400 โทร 089-123-4567", "ผู้รับ คุณ[ชื่อ] [ที่อยู่] โทร [เบอร์โทร]"],
    ["a room keyword inside the span", "ห้องเลขที่ 504 ชั้น 5 คอนโดริมน้ำ", "[ที่อยู่]"],
  ])("excludes or keeps: %s", (_label, text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it("ends at the last area part when there is no postal code", () => {
    expect(addressValues("ส่งมาที่ 61/2 ถนนประชาราษฎร์ อ.เมือง จ.นนทบุรี นะครับ")).toEqual(["61/2 ถนนประชาราษฎร์ อ.เมือง จ.นนทบุรี"]);
  });

  it("splits around a phone number inside an address instead of dropping it", () => {
    const result = redact("12/3 ซ.อารีย์ 2 โทร 0812345678 ถนนพหลโยธิน แขวงสามเสนใน");
    expect(result.text).toBe("[ที่อยู่] โทร [เบอร์โทร] [ที่อยู่]");
  });
});

describe("address — each part", () => {
  it.each([
    ["house number + road", "45 ถนนพหลโยธิน", "[ที่อยู่]"],
    ["house number range + road", "123-125 ถนนเจริญกรุง แขวงบางรัก", "[ที่อยู่]"],
    ["house number + postal code", "99/12 10240", "[ที่อยู่]"],
    ["บ้านเลขที่ alone", "บ้านเลขที่ 45 ค่ะ", "บ้านเลขที่ [ที่อยู่] ค่ะ"],
    ["a date-like house number + soi", "12/3 ซ.อารีย์ 2", "[ที่อยู่]"],
    ["a date-like house number + postal code", "12/3 กทม 10400", "[ที่อยู่]"],
    ["หมู่ + ตำบล", "99 / 12 หมู่ 5 ต.สันทราย", "[ที่อยู่]"],
    ["village + road", "ฝากไว้ที่ป้อมยาม หมู่บ้านพฤกษาวิลล์ 32 ถนนลำลูกกา ค่ะ", "ฝากไว้ที่ป้อมยาม [ที่อยู่] ค่ะ"],
    ["ม.บ้าน", "77/1 ม.บ้านชลลดา ถ.กาญจนาภิเษก บางบัวทอง นนทบุรี 11110", "[ที่อยู่]"],
    ["condo + room + floor", "คอนโดเดอะเบส ห้อง 1504 ชั้น 15", "[ที่อยู่]"],
    ["building + floor + road", "ส่งไปที่ทำงาน อาคารสาทรซิตี้ทาวเวอร์ ชั้น 12 ถนนสาทรใต้ ค่ะ", "ส่งไปที่ทำงาน [ที่อยู่] ค่ะ"],
    ["dorm + building letter + room", "ตึก A ชั้น 3 ห้อง 305 หอพักสุขใจ ซ.งามวงศ์วาน 20", "[ที่อยู่]"],
    ["soi + road", "12/3ซ.อารีย์2ถ.พหลโยธิน", "[ที่อยู่]"],
    ["subdistrict + district", "แขวงลาดยาว เขตจตุจักร", "[ที่อยู่]"],
    ["a subdistrict named ถนน…", "แขวงถนนพญาไท เขตราชเทวี กรุงเทพฯ 10400", "แขวง[ที่อยู่]"],
  ])("%s", (_label, text, expected) => {
    expect(redacted(text)).toBe(expected);
  });
});

describe("address — one part is enough after a label or a delivery cue", () => {
  it.each([
    ["ที่อยู่ + soi", "ที่อยู่ ซ.วัดด่าน 3 ค่ะ", "ที่อยู่ [ที่อยู่] ค่ะ"],
    ["ที่อยู่ + subdistrict", "ที่อยู่ แขวงลาดยาว", "ที่อยู่ [ที่อยู่]"],
    ["ที่อยู่ + district and province", "ที่อยู่ อ.หาดใหญ่ จ.สงขลา 90110", "ที่อยู่ [ที่อยู่]"],
    ["ส่งมาที่ + soi", "ส่งมาที่ ซ.อารีย์ 2 นะคะ", "ส่งมาที่ [ที่อยู่] นะคะ"],
    ["ส่งที่ + subdistrict", "ส่งที่ ต.ช้างเผือก ได้ไหมคะ", "ส่งที่ [ที่อยู่] ได้ไหมคะ"],
    ["ส่งที่ + named village", "ส่งที่ หมู่บ้านศุภาลัยวิลล์ ค่ะ", "ส่งที่ [ที่อยู่] ค่ะ"],
    ["บ้านอยู่ + road", "บ้านอยู่ ถนนเจริญกรุง 54", "บ้านอยู่ [ที่อยู่]"],
    ["ย้ายไปอยู่ + condo and room", "ผมย้ายไปอยู่ คอนโดลุมพินีวิลล์ ห้อง 812 แล้วครับ", "ผมย้ายไปอยู่ [ที่อยู่] แล้วครับ"],
  ])("%s", (_label, text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it.each([
    "ส่งที่ห้อง 504 ได้ไหมคะ",
    "ส่งที่คอนโดแถวอโศกได้ไหมคะ",
    "สินค้าที่อยู่ในตะกร้าหายไปค่ะ",
    "ที่อยู่อีเมลเปลี่ยนได้ไหมคะ",
    "ของที่อยู่บนชั้น 2 ของตู้หักค่ะ",
  ])("keeps %s", (text) => {
    expect(redacted(text)).toBe(text);
  });
});

describe("address — English", () => {
  it.each([
    "88/123 Moo 4, Soi Sukhumvit 101/1, Sukhumvit Rd., Bang Chak, Phra Khanong, Bangkok 10260",
    "Room 1203, Lumpini Place Rama 9, 88 Rama 9 Rd., Huai Khwang, Bangkok 10310",
    "Unit 5B, 99 Wireless Road, Lumphini, Pathum Wan, Bangkok 10330",
    "123/4 Soi Ari 2, Phahonyothin Rd, Phaya Thai, Bangkok 10400",
  ])("redacts %s whole", (text) => {
    expect(redacted(text)).toBe("[ที่อยู่]");
  });

  it("keeps the label and the country", () => {
    expect(redacted("Ship to: 99 Sukhumvit Rd, Bangkok 10110 Thailand")).toBe("Ship to: [ที่อยู่] Thailand");
  });
});

describe("address — hard negatives (one keyword, a number or an area is not an address)", () => {
  it.each([
    // generic place words
    "ถนนคนเดินวันอาทิตย์มีบูธของร้านไหมคะ",
    "อย่าซอยจุ๊เลยค่ะ ของมาถึงแล้ว",
    "หมู่บ้านไม่ให้รถขนส่งเข้า ต้องทำยังไงคะ",
    "หมู่บ้านจัดสรรส่งถึงหน้าบ้านไหม",
    "ซอยลึก ให้โทรก่อนเข้าซอยนะคะ",
    "ถนนหน้าบ้านกำลังซ่อม ส่งเข้าไม่ได้ค่ะ",
    "อาคารพาณิชย์ส่งได้ไหมคะ",
    "ส่งทุกตำบล ทุกอำเภอ ทั่วประเทศไหมคะ",
    "นายอำเภอสั่งของไปแจกค่ะ",
    "ส่งต่างจังหวัดกี่วันคะ",
    "ส่งฟรีในเขตกรุงเทพและปริมณฑลไหมคะ",
    "รับของที่ Drop Point ปากซอยลาดพร้าว 71 ได้ไหม",
    // shelves, rooms and sizes in a home-goods shop
    "ชั้นวางของ 4 ชั้น ขนาด 60x30x120 ซม. รับน้ำหนักได้กี่กิโลคะ",
    "ชั้นวาง 120/60 ซม. ส่งนนทบุรีกี่วัน",
    "บ้านชั้น 2 มีห้อง 3 ห้อง ใช้ม่านกี่ชุด",
    "บ้าน 2 ชั้น 3 ห้องนอน ต้องใช้ผ้าม่านกี่ผืน",
    "ตู้ 4 ชั้น 12 ช่อง สีขาว",
    "มีดซอย 8 นิ้ว สแตนเลส",
    "ไซซ์ S 36/27, M 38/28, L 40/29, XL 42/30",
    "ลูกเรียน ม.4 ใส่ชุดไซซ์ไหนดีคะ",
    // dates, codes, prices
    "สั่งไปเมื่อ 12/10 ส่งกทมยังไม่ถึง",
    "รอบส่ง 25/10 กับ 28/10 ค่ะ",
    "สินค้าล็อต 12/2026 ส่ง กทม ได้ไหม",
    "ราคา 12500 บาท ส่ง กทม ฟรีไหมคะ",
    "รหัสไปรษณีย์ 10110 อยู่ในพื้นที่ส่งฟรีไหมคะ",
    "เลขที่คำสั่งซื้อ BT2610-0142 กับ BT2610-0187 ค่ะ",
    "Hatari Tower Fan 16 นิ้ว ส่ง กทม ฟรีไหม",
    "รุ่น Road Runner 2 มีไซซ์ 42 ไหม",
    // a district, province and postal code is an area, not a street address
    "อยู่ อ.หาดใหญ่ จ.สงขลา 90110 ส่งกี่วันคะ",
    "พัสดุถึงศูนย์คัดแยก บางนา กรุงเทพฯ 10260 แล้วค่ะ",
  ])("keeps %s", (text) => {
    expect(redacted(text)).toBe(text);
  });

  it("does not read a house-like number as an address inside a bank account or national id", () => {
    expect(redacted("บัญชีเลขที่ 561 2 99403 7 ครับ")).toBe("บัญชีเลขที่ [เลขบัญชี] ครับ");
    expect(redacted("เลขบัตร 3 1012 34567 89 3 ค่ะ")).toBe("เลขบัตร [เลขบัตรประชาชน] ค่ะ");
  });
});

describe("address — places are not names", () => {
  it.each([
    "ส่ง อ.ปาย จ.แม่ฮ่องสอน มีค่าส่งเพิ่มไหมคะ",
    "ส่งฟรีทั่วประเทศ ยกเว้น อ.เกาะสมุย จ.สุราษฎร์ธานี และ อ.ปาย จ.แม่ฮ่องสอน",
  ])("keeps %s (อ. is อำเภอ here, not อาจารย์)", (text) => {
    expect(redacted(text)).toBe(text);
  });

  it("still reads อ. before a lone name as a title", () => {
    expect(redacted("อ.สมชาย ส่งเกรดแล้ว")).toBe("อ.[ชื่อ] ส่งเกรดแล้ว");
  });

  it("does not spread a district name found inside an address", () => {
    expect(redacted("ต.หนองหาร อ.สันทราย จ.เชียงใหม่ 50290 ส่วนร้านสันทรายสาขาเดิมปิดแล้ว")).toBe(
      "[ที่อยู่] ส่วนร้านสันทรายสาขาเดิมปิดแล้ว",
    );
  });
});

describe("address — the shop's own address", () => {
  const shopAddress = "88/8 ถนนบางนา-ตราด แขวงบางนาใต้ เขตบางนา กรุงเทพฯ 10260";

  it("keeps an address introduced as a branch, warehouse or return address", () => {
    expect(redacted(`ที่อยู่สำหรับส่งคืนสินค้า: ${shopAddress}`)).toBe(`ที่อยู่สำหรับส่งคืนสินค้า: ${shopAddress}`);
    expect(redacted(`ที่อยู่สาขา 99/9 ถนนแจ้งวัฒนะ 10210 ค่ะ`)).toBe("ที่อยู่สาขา 99/9 ถนนแจ้งวัฒนะ 10210 ค่ะ");
    expect(redacted(`คลังสินค้าตั้งอยู่ที่ ${shopAddress}`)).toBe(`คลังสินค้าตั้งอยู่ที่ ${shopAddress}`);
  });

  it.each([
    ["คุณสมศรี ใบเตยช็อปส่งของผิดค่ะ", "คุณ[ชื่อ] ใบเตยช็อปส่งของผิดค่ะ"],
    ["นายวิชัย ใบเตยช็อป สั่งของไปค่ะ", "นาย[ชื่อ] ใบเตยช็อป สั่งของไปค่ะ"],
    ["ผู้ติดต่อ: สมศรี ใบเตยช็อป", "ผู้ติดต่อ: [ชื่อ] ใบเตยช็อป"],
    ["Khun Somsri BaiToey Shop order", "Khun [ชื่อ] BaiToey Shop order"],
  ])("keeps an allowlisted shop name but still removes the person's name read with it: %s", (text, expected) => {
    expect(redact(text, { allowlist: ["ใบเตยช็อป", "BaiToey Shop"] }).text).toBe(expected);
  });

  it("keeps an allowlisted address but redacts the shopper's own next to it", () => {
    const text = `ส่งคืนไปที่ ${shopAddress} แล้ว ของใหม่ส่งมาที่ 12/3 ซ.อารีย์ 2 นะคะ`;
    expect(redact(text, { allowlist: [shopAddress] }).text).toBe(`ส่งคืนไปที่ ${shopAddress} แล้ว ของใหม่ส่งมาที่ [ที่อยู่] นะคะ`);
  });
});

describe("address — placeholder plumbing", () => {
  it("is stripped before search", () => {
    expect(withoutPlaceholders("ส่งที่ [ที่อยู่] ได้ไหม")).toBe("ส่งที่ ได้ไหม");
  });

  it("is not affected by long hostile input", () => {
    const inputs = ["ซอย" + "กข".repeat(4000), "ซอยถนนแขวงเขต".repeat(800), "Abc 12 ".repeat(1500) + "Roa", "12/3 ม.4 ต.บางพูด ".repeat(500)];
    const started = performance.now();
    for (const input of inputs) redact(input);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("pickNonOverlapping with a splittable candidate", () => {
  it("keeps the pieces a higher-priority candidate does not cover, trimmed of separators", () => {
    const text = "12/3 ซ.อารีย์, 0812345678, ถ.พหลโยธิน";
    const address = { ...toCandidate("address", 6, 0, text), splittable: true };
    const phone = toCandidate("phone", 4, text.indexOf("08"), "0812345678");
    expect(pickNonOverlapping([address, phone]).map((candidate) => [candidate.type, candidate.value])).toEqual([
      ["address", "12/3 ซ.อารีย์"],
      ["phone", "0812345678"],
      ["address", "ถ.พหลโยธิน"],
    ]);
  });

  it("still drops a candidate that is not splittable", () => {
    const name = toCandidate("name", 7, 0, "สมชาย ใจดี");
    const address = toCandidate("address", 6, 6, "ใจดี");
    expect(pickNonOverlapping([name, address]).map((candidate) => candidate.type)).toEqual(["address"]);
  });
});

describe("measurePiiReport with addresses", () => {
  const measured = (text: string, value: string) => {
    const result = redact(text);
    return { originalTexts: [text], redactedTexts: [result.text], spans: result.spans, planted: [{ type: "address" as const, value }] };
  };

  it("counts a fully redacted address as removed", () => {
    const report = measurePiiReport([measured("ส่งที่ 12/3 ซ.อารีย์ 2 กทม 10400 ค่ะ", "12/3 ซ.อารีย์ 2 กทม 10400")]);
    expect(report.by_type.find((entry) => entry.type === "address")).toEqual({ type: "address", planted: 1, removed: 1 });
    expect(report.false_positives).toBe(0);
  });

  it("counts an address whose house number is left as a miss", () => {
    const report = measurePiiReport([
      {
        originalTexts: ["12/3 ซ.อารีย์ 2 กทม 10400"],
        redactedTexts: ["12/3 [ที่อยู่]"],
        spans: [],
        planted: [{ type: "address", value: "12/3 ซ.อารีย์ 2 กทม 10400" }],
      },
    ]);
    expect(report.by_type.find((entry) => entry.type === "address")?.removed).toBe(0);
  });
});
