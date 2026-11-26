#!/usr/bin/env node
// Generates data/chats/chats.json: 150 fictional past chats between shoppers and the admins of ใบเตยช็อป
// (LINE OA, the website chat and the shop's chat on มะปรางมาร์เก็ต), with planted (fake) personal data and
// ground truth for the seed script and the redaction measurement.
// Deterministic: a fixed-seed PRNG, so every run writes byte-identical output.
// Dependency-free (Node 22). Usage: node data/scripts/generate-chats.mjs
//
// `good` answers follow data/manual and data/products.json as they stood on the chat date; `outdated` answers
// state a value from before a change in data/manual/policy-changes.md (and are dated before it); `wrong`
// answers contain an admin's mistake. The chat-only resolutions (data/CHAT_ONLY_TOPICS.md) exist only here.
// Order and tracking numbers are historical (never an id of data/orders.json) and are listed in
// `case_values` with the case's dates and amounts, so a summary that keeps them can be rejected.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_FILE = join(DATA_DIR, "chats", "chats.json");
const SEED = 0x6d616c69;
const WINDOW = ["2025-11-01", "2026-10-27"];
// Dated changes (data/manual/policy-changes.md): good answers on these topics are dated on or after the
// change, outdated ones before it.
const CHANGE = {
  freeShipping: "2026-03-01", // 599 → 699 ฿
  codFee: "2026-05-01", // 20 → 30 ฿
  returnWindow: "2026-07-01", // 14 → 7 days (points credited 14 → 7 days after delivery)
  carrier: "2026-08-01", // พัสดุทันใจ 50 ฿ (PT…) → ส่งไวเอ็กซ์เพรส 45 ฿ (SW…TH); express upgrade 40 → 45 ฿
  pointsRate: "2026-09-01", // 20 → 25 ฿ per point
};
const REAL_ORDER_IDS = new Set(JSON.parse(readFileSync(join(DATA_DIR, "orders.json"), "utf8")).map((o) => o.id));

// ---------- PRNG ----------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(SEED);
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const chance = (p) => rand() < p;

// ---------- people and addresses ----------

const FEMALE = [
  ["พิมพ์ชนก", "pimchanok"], ["สุภาวดี", "supawadee"], ["กนกวรรณ", "kanokwan"], ["ศิริพร", "siriporn"],
  ["ปวีณา", "paweena"], ["วรรณิภา", "wannipa"], ["ชนิดา", "chanida"], ["อรอุมา", "onuma"], ["จิราพร", "jiraporn"],
  ["ณัฐธิดา", "nattida"], ["กัญญารัตน์", "kanyarat"], ["สุนิสา", "sunisa"], ["พรทิพย์", "pornthip"],
  ["รัตนา", "rattana"], ["อัญชลี", "anchalee"], ["เบญจวรรณ", "benjawan"], ["ธิดารัตน์", "thidarat"],
  ["นันทนา", "nantana"], ["มณีรัตน์", "maneerat"], ["ปิยะนุช", "piyanuch"], ["วิภาวี", "wipawee"],
  ["ลักขณา", "lakkana"], ["สุพัตรา", "supattra"], ["กมลชนก", "kamonchanok"], ["อรทัย", "orathai"],
  ["เพ็ญศรี", "pensri"], ["ชุติมา", "chutima"], ["นภัสสร", "napatsorn"],
];
const MALE = [
  ["ธนพล", "thanapol"], ["วีระพงษ์", "weerapong"], ["สมชาย", "somchai"], ["ณัฐวุฒิ", "nattawut"],
  ["กิตติศักดิ์", "kittisak"], ["อนุชา", "anucha"], ["ประเสริฐ", "prasert"], ["สุรเชษฐ์", "surachet"],
  ["ภาณุพงศ์", "panupong"], ["ชยพล", "chayapol"], ["ธีรวัฒน์", "teerawat"], ["อภิชาติ", "apichat"],
  ["วรวุฒิ", "worawut"], ["ศุภชัย", "supachai"], ["เอกชัย", "ekkachai"], ["พงศกร", "pongsakorn"],
  ["สิทธิชัย", "sittichai"], ["จักรพันธ์", "jakkapan"], ["ปกรณ์", "pakorn"], ["ไพโรจน์", "pairoj"],
  ["นพดล", "noppadol"], ["อดิศร", "adisorn"], ["ธวัชชัย", "tawatchai"],
];
const SURNAMES = [
  ["ใจดี", "jaidee"], ["ทองมา", "thongma"], ["แก้วประเสริฐ", "kaewprasert"], ["บุญมา", "boonma"],
  ["สุขสวัสดิ์", "suksawat"], ["รัตนวงศ์", "rattanawong"], ["ศรีวงศ์", "sriwong"], ["พงษ์พานิช", "pongpanich"],
  ["จันทร์หอม", "janhom"], ["เพชรรัตน์", "petcharat"], ["วงศ์สวัสดิ์", "wongsawat"], ["ชัยมงคล", "chaimongkol"],
  ["อินทร์แก้ว", "inkaew"], ["กิตติวงศ์", "kittiwong"], ["สมบูรณ์ชัย", "somboonchai"], ["นาคสุข", "naksuk"],
  ["บุญเรือง", "boonruang"], ["ปัญญาดี", "panyadee"], ["หอมจันทร์", "homjan"], ["สายทอง", "saithong"],
  ["มณีวงศ์", "maneewong"], ["ศรีสวัสดิ์", "srisawat"], ["เจริญผล", "charoenphon"], ["วัฒนกุล", "wattanakul"],
];
const MAIL_DOMAINS = ["mail.example", "inbox.example", "post.example"];
// Fictional banks for shoppers' refund accounts (the shop's own bank is ธนาคารรวมใจ).
const BANKS = ["ธนาคารทองสมุทร", "ธนาคารนครชัย", "ธนาคารศรีเมือง", "ธนาคารรวมใจ"];

const usedDigits = new Set();
function uniqueDigits(make) {
  for (;;) {
    const d = make();
    if (!usedDigits.has(d)) {
      usedDigits.add(d);
      return d;
    }
  }
}
const digits = (n) => Array.from({ length: n }, () => int(0, 9)).join("");
// Fictional numbers only: mobiles in the unassigned 0x0-000-xxxx block.
const newMobile = () => uniqueDigits(() => `0${pick(["6", "8", "9"])}0000${digits(4)}`);

function newPerson(gender) {
  const g = gender ?? pick(["f", "m"]);
  const [first, firstEn] = pick(g === "f" ? FEMALE : MALE);
  const [last, lastEn] = pick(SURNAMES);
  const title = g === "f" ? pick(["นางสาว", "นาง", "น.ส.", "คุณ"]) : pick(["นาย", "คุณ"]);
  const email = chance(0.6) ? `${firstEn}.${lastEn[0]}@${pick(MAIL_DOMAINS)}` : `${firstEn}${int(10, 99)}@${pick(MAIL_DOMAINS)}`;
  return { g, title, first, last, email, mobile: newMobile() };
}

// [แขวง, เขต, postcode, soi or road]
const BKK_AREAS = [
  ["หัวหมาก", "บางกะปิ", "10240", "ซอยรามคำแหง 24"], ["ลาดยาว", "จตุจักร", "10900", "ซอยงามวงศ์วาน 25"],
  ["บางจาก", "พระโขนง", "10260", "ซอยสุขุมวิท 95"], ["สามเสนใน", "พญาไท", "10400", "ซอยพหลโยธิน 7"],
  ["บางแค", "บางแค", "10160", "ซอยเพชรเกษม 63"], ["คลองจั่น", "บางกะปิ", "10240", "ซอยนวมินทร์ 42"],
];
// [ตำบล, อำเภอ, จังหวัด, postcode]
const PROVINCE_AREAS = [
  ["บางพูด", "ปากเกร็ด", "นนทบุรี", "11120"], ["บางรักพัฒนา", "บางบัวทอง", "นนทบุรี", "11110"],
  ["คลองหนึ่ง", "คลองหลวง", "ปทุมธานี", "12120"], ["บางเมือง", "เมืองสมุทรปราการ", "สมุทรปราการ", "10270"],
  ["ในเมือง", "เมืองขอนแก่น", "ขอนแก่น", "40000"], ["สุเทพ", "เมืองเชียงใหม่", "เชียงใหม่", "50200"],
  ["หาดใหญ่", "หาดใหญ่", "สงขลา", "90110"], ["หนองปรือ", "บางละมุง", "ชลบุรี", "20150"],
  ["ในเมือง", "เมืองนครราชสีมา", "นครราชสีมา", "30000"], ["ท่าศาลา", "เมืองลพบุรี", "ลพบุรี", "15000"],
];
// [ตำบล, อำเภอ, จังหวัด, postcode, island]
const ISLAND_AREAS = [
  ["บ่อผุด", "เกาะสมุย", "สุราษฎร์ธานี", "84320", "เกาะสมุย"], ["เกาะพะงัน", "เกาะพะงัน", "สุราษฎร์ธานี", "84280", "เกาะพะงัน"],
  ["เกาะช้าง", "เกาะช้าง", "ตราด", "23170", "เกาะช้าง"], ["เกาะลันตาใหญ่", "เกาะลันตา", "กระบี่", "81150", "เกาะลันตา"],
];
const house = () => (chance(0.6) ? `${int(1, 199)}/${int(1, 99)}` : `${int(1, 399)}`);

/** A full address from the house number to the postcode, in one of the usual written forms. */
function formatAddress(kind, area) {
  if (kind === "bkk") {
    const [khwaeng, khet, zip, soi] = area;
    return pick([
      () => `${house()} ${soi} แขวง${khwaeng} เขต${khet} กรุงเทพมหานคร ${zip}`,
      () => `เลขที่ ${house()} ${soi} แขวง${khwaeng} เขต${khet} กรุงเทพฯ ${zip}`,
      () => `${house()} ${soi.replace("ซอย", "ซ.")} แขวง${khwaeng} เขต${khet} กทม. ${zip}`,
    ])();
  }
  const [tambon, amphoe, province, zip] = area;
  return pick([
    () => `${house()} หมู่ ${int(1, 12)} ตำบล${tambon} อำเภอ${amphoe} จังหวัด${province} ${zip}`,
    () => `${house()} ม.${int(1, 12)} ต.${tambon} อ.${amphoe} จ.${province} ${zip}`,
    () => `บ้านเลขที่ ${house()} หมู่ที่ ${int(1, 12)} ต.${tambon} อ.${amphoe} จ.${province} ${zip}`,
  ])();
}

// ---------- formatting ----------

const MIN = 60_000;
const DAY = 86_400_000;
const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const p2 = (n) => String(n).padStart(2, "0");
const p4 = (n) => String(n).padStart(4, "0");
// Times are Bangkok local time stored as UTC fields, printed with +07:00.
const dayMs = (ymd) => Date.parse(`${ymd}T00:00:00Z`);
const D = (t) => new Date(t);
const ymdOf = (t) => `${D(t).getUTCFullYear()}-${p2(D(t).getUTCMonth() + 1)}-${p2(D(t).getUTCDate())}`;
const iso = (t) => `${ymdOf(t)}T${p2(D(t).getUTCHours())}:${p2(D(t).getUTCMinutes())}:00+07:00`;
const dm = (t) => `${D(t).getUTCDate()} ${TH_MONTH[D(t).getUTCMonth()]}`;
const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const prevDay = (ymd) => ymdOf(dayMs(ymd) - DAY);

function fmtMobile(d, style) {
  if (style === 0) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (style === 1) return d;
  if (style === 2) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return `+66 ${d.slice(1, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}
function newNationalId() {
  return uniqueDigits(() => {
    const d = [int(1, 8), ...Array.from({ length: 11 }, () => int(0, 9))];
    const sum = d.reduce((s, x, i) => s + x * (13 - i), 0);
    return [...d, (11 - (sum % 11)) % 10].join("");
  });
}
const fmtNationalId = (s, dashed) => (dashed ? `${s[0]}-${s.slice(1, 5)}-${s.slice(5, 10)}-${s.slice(10, 12)}-${s[12]}` : s);
const newAccount = () => uniqueDigits(() => `${int(1, 9)}${digits(9)}`);
const fmtAccount = (a) => `${a.slice(0, 3)}-${a[3]}-${a.slice(4, 9)}-${a[9]}`;

// ---------- context ----------

const usedRefs = new Set();
function uniqueRef(make) {
  for (;;) {
    const r = make();
    if (!usedRefs.has(r) && !REAL_ORDER_IDS.has(r)) {
      usedRefs.add(r);
      return r;
    }
  }
}
const ALNUM = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeContext(q, v, ch, start, cust, agentGender, wantPii) {
  const pii = [];
  const caseValues = [];
  const reg = (type, value) => {
    if (!pii.some((p) => p.type === type && p.value === value)) pii.push({ type, value });
    return value;
  };
  const cv = (value) => {
    if (!caseValues.includes(value)) caseValues.push(value);
    return value;
  };
  const f = cust.g === "f";
  const c = {
    q, v, ch, t: start, cust, wantPii, pii, caseValues, reg, cv,
    cp: f ? "ค่ะ" : "ครับ", cq: f ? "คะ" : "ครับ", cn: f ? "นะคะ" : "นะครับ", me: f ? pick(["ดิฉัน", "เรา", "หนู"]) : "ผม",
    ap: agentGender === "f" ? "ค่ะ" : "ครับ", aq: agentGender === "f" ? "คะ" : "ครับ", an: agentGender === "f" ? "นะคะ" : "นะครับ",
    refId: null,
  };
  // Personal data (registered as planted pii).
  c.full = (p) => (reg("name", p.first), reg("name", p.last), `${p.title}${p.first} ${p.last}`);
  c.khun = (p) => (reg("name", p.first), `คุณ${p.first}`);
  c.mobile = (d = newMobile(), style = int(0, 3)) => reg("phone", fmtMobile(d, style));
  c.email = (p) => reg("email", p.email);
  c.nid = () => reg("national_id", fmtNationalId(newNationalId(), chance(0.5)));
  c.acct = () => reg("bank_account", fmtAccount(newAccount()));
  c.addr = (kind = chance(0.4) ? "bkk" : "prov") => reg("address", formatAddress(kind, pick(kind === "bkk" ? BKK_AREAS : PROVINCE_AREAS)));
  c.islandAddr = () => {
    const area = pick(ISLAND_AREAS);
    return { island: area[4], text: reg("address", formatAddress("prov", area)) };
  };
  c.person = () => {
    for (;;) {
      const p = newPerson();
      if (p.first !== cust.first) return p;
    }
  };
  /** "ชื่อผู้รับ … เบอร์ …" when this chat carries personal data, else a neutral phrase. */
  c.recipient = (p = c.person()) => (wantPii ? `ผู้รับคือ${c.full(p)} เบอร์ ${c.mobile(p.mobile)}` : "ผู้รับเป็นคนที่บ้าน");
  // Case details (registered as case_values).
  c.order = (daysBack = int(1, 6)) => {
    const at = start - daysBack * DAY;
    const yymm = `${String(D(at).getUTCFullYear()).slice(2)}${p2(D(at).getUTCMonth() + 1)}`;
    return cv(uniqueRef(() => `BT${yymm}-${p4(int(1, 999))}`));
  };
  c.mpr = () => cv(uniqueRef(() => `MPR${Array.from({ length: 8 }, () => pick([...ALNUM])).join("")}`));
  c.track = (kind = "standard") => {
    if (kind === "express") return cv(uniqueRef(() => `DJ${digits(8)}`));
    if (kind === "same_day") return cv(uniqueRef(() => `MR-${digits(6)}`));
    return cv(uniqueRef(() => (ymdOf(start) < CHANGE.carrier ? `PT${digits(9)}` : `SW${digits(9)}TH`)));
  };
  c.amt = (n) => cv(`${money(n)} บาท`);
  c.day = (daysBack) => cv(dm(start - daysBack * DAY));
  /** The shopper's order reference as its own sentence: a BT number, or an MPR number on the marketplace. */
  c.ref = (daysBack) => {
    c.refId = c.ch === "marketplace" ? c.mpr() : c.order(daysBack);
    return `${pick(["ออเดอร์", "เลขคำสั่งซื้อ", "คำสั่งซื้อ"])} ${c.refId} ${c.cp} `;
  };
  c.ago = () => pick(["เมื่อวาน", "เมื่อเช้า", "เมื่อคืน", "เมื่อวานซืน"]);
  return c;
}

// ---------- templates ----------
// Each template: { topic, ch: channels it may use, win?(quality) → [from, to], build(c) → [["c"|"a", text], ...] }.
// An admin's general answer sentences carry no case detail; case details sit in their own sentences.

const onOrAfter = (d) => [d, WINDOW[1]];
const before = (d) => [WINDOW[0], prevDay(d)];
const changeWindow = (d) => (q) => (q === "outdated" ? before(d) : onOrAfter(d));
const T = {};

// ----- chat-only topics (data/CHAT_ONLY_TOPICS.md) -----

T.satang = {
  topic: "promptpay-amount-satang-mismatch", ch: ["line", "line", "website"],
  build(c) {
    const total = pick([649, 789, 1049, 1189, 1349, 2139]);
    const paid = Math.ceil(total / 10) * 10 + pick([0, 0, 10]);
    const t = [["c", `${c.ref()}โอนพร้อมเพย์ไปแล้วตั้งแต่${c.ago()} ยอดโอน ${c.amt(paid)} ${c.cp} แอปธนาคารให้แก้ยอดได้เลยปัดขึ้นไป แต่สถานะยังขึ้นว่ารอชำระเงินอยู่เลย ต้องโอนใหม่ไหม${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ยอดของคำสั่งซื้อ ${c.refId} คือ ${c.amt(total)} ${c.ap} รบกวนโอนใหม่อีกครั้งให้ตรงกับยอดในคำสั่งซื้อ${c.ap} ส่วนยอดที่โอนมาก่อนหน้า ระบบจะคืนเข้าบัญชีให้อัตโนมัติภายใน 7 วัน${c.ap}`]);
      t.push(["c", `ต้องโอนอีกรอบจริง ๆ เหรอ${c.cq}`]);
      t.push(["a", `ใช่${c.ap} ระบบต้องได้รับยอดที่ตรงกันพอดีถึงจะเปลี่ยนสถานะ${c.ap}`]);
      return t;
    }
    t.push(["a", `ยอดของคำสั่งซื้อ ${c.refId} คือ ${c.amt(total)} ${c.ap} พร้อมเพย์ยืนยันการชำระเงินอัตโนมัติได้เฉพาะเมื่อยอดที่โอนตรงกับยอดในคำสั่งซื้อทุกบาททุกสตางค์${c.ap} ถ้าโอนปัดเศษหรือแก้ยอดเองจนยอดไม่ตรง ระบบจะจับคู่ให้เองไม่ได้ สถานะจึงยังเป็นรอชำระเงิน${c.ap}`]);
    t.push(["a", `กรณีนี้ไม่ต้องโอนซ้ำ${c.an} ส่งรูปสลิปในแชตนี้ แอดมินจะตรวจกับยอดเงินเข้าของร้านแล้วยืนยันการชำระเงินให้${c.ap} ส่วนที่โอนเกินมา ร้านคืนให้ภายใน 3 วันทำการหลังได้รับเลขบัญชี หรือเก็บเป็นเครดิตร้านไว้ใช้ครั้งถัดไปก็ได้${c.ap}`]);
    if (c.wantPii && chance(0.6)) {
      t.push(["c", `ส่งสลิปให้แล้ว${c.cp} ส่วนที่เกินโอนคืนเข้า${pick(BANKS)} เลขบัญชี ${c.acct()} ชื่อบัญชี ${c.full(c.cust)} ${c.cp}`]);
      t.push(["a", `ยืนยันการชำระเงินของคำสั่งซื้อ ${c.refId} แล้ว${c.ap} ส่วนต่าง ${c.amt(paid - total)} จะโอนคืนตามบัญชีที่แจ้ง${c.ap}`]);
    } else {
      t.push(["c", `ส่งสลิปให้แล้ว${c.cp} ส่วนที่เกินเก็บเป็นเครดิตร้านไว้ก็ได้${c.cp}`]);
      t.push(["a", `ยืนยันการชำระเงินของคำสั่งซื้อ ${c.refId} แล้ว${c.ap} ส่วนต่าง ${c.amt(paid - total)} เข้าเครดิตร้านในบัญชีแล้ว${c.ap}`]);
    }
    return t;
  },
};

T.e1 = {
  topic: "airfryer-e1-basket", ch: ["line", "website", "marketplace"],
  build(c) {
    const t = [["c", `${chance(0.5) ? c.ref(int(5, 20)) : ""}หม้อทอดไร้น้ำมัน 5 ลิตรที่สั่งไปใช้ได้ ${int(2, 6)} ครั้ง วันนี้หน้าจอขึ้น E1 แล้วเครื่องไม่ยอมทำงานเลย${c.cp} เครื่องเสียหรือเปล่า${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `รหัส E1 คือเครื่องร้อนเกินกำหนด${c.ap} ให้ถอดปลั๊กพักเครื่องไว้ประมาณ 30 นาทีแล้วค่อยเปิดใช้ใหม่${c.ap}`]);
      t.push(["c", `พักไปชั่วโมงนึงแล้วก็ยังขึ้น E1 เหมือนเดิม${c.cp}`]);
      t.push(["a", `ถ้าพักแล้วยังขึ้นอยู่ แจ้งเคลมประกันได้เลย${c.ap}`]);
      return t;
    }
    t.push(["a", `รหัส E1 ที่หน้าจอหม้อทอดไร้น้ำมัน 5 ลิตร หมายถึงเครื่องตรวจไม่พบตะกร้า${c.ap} ให้ดึงตะกร้าออกแล้วดันตะกร้ากลับเข้าไปให้สุดจนได้ยินเสียงคลิก เครื่องจึงจะเริ่มทำงาน${c.ap}`]);
    t.push(["a", `อาการนี้มักเกิดหลังล้างตะกร้าแล้วใส่กลับไม่สุด หรือมีเศษอาหารติดที่ร่องราง${c.ap} ถ้าดันตะกร้าจนคลิกแล้วยังขึ้น E1 อยู่ แจ้งเคลมประกันพร้อมวิดีโออาการได้${c.ap}`]);
    t.push(["c", pick([`ลองดันใหม่จนคลิกแล้วใช้ได้แล้ว${c.cp}`, `ได้แล้ว${c.cp} ตะกร้าใส่ไม่สุดจริง ๆ`])]);
    return t;
  },
};

T.fountain = {
  topic: "cat-fountain-pump-noise", ch: ["line", "website", "marketplace"],
  build(c) {
    const weeks = int(3, 6);
    const t = [["c", `น้ำพุแมว 2 ลิตรใช้มาได้ประมาณ ${weeks} อาทิตย์ ช่วงนี้ปั๊มเสียงดังหึ่ง ๆ ตลอดเวลา${c.cp} แมวไม่ค่อยกล้ากินน้ำเลย ต้องทำยังไง${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ปั๊มที่เสียงดังขึ้นแปลว่ามอเตอร์ปั๊มเสื่อมแล้ว${c.ap} ต้องเปลี่ยนเป็นปั๊มใหม่อย่างเดียว ซ่อมหรือทำความสะอาดไม่หาย${c.ap}`]);
      return t;
    }
    t.push(["a", `ปั๊มน้ำพุแมวที่เสียงดังขึ้นหลังใช้ไปหลายสัปดาห์ ส่วนใหญ่เกิดจากคราบหินปูนหรือเส้นขนพันใบพัดปั๊ม${c.ap} ให้ถอดปั๊มออก แกะฝาครอบใบพัด แล้วแช่ใบพัดในน้ำผสมน้ำส้มสายชูเจือจางประมาณ 15 นาที ก่อนล้างและประกอบกลับ${c.ap}`]);
    t.push(["a", `ตอนประกอบกลับให้ตั้งปั๊มให้จมน้ำทั้งตัว ถ้าระดับน้ำต่ำกว่าปั๊ม ปั๊มจะดูดอากาศและเสียงดังได้เช่นกัน${c.ap} ถ้าทำความสะอาดแล้วยังดังอยู่ เคลมปั๊มได้ในระยะประกัน 6 เดือน${c.ap}`]);
    if (chance(0.5)) t.push(["c", `ล้างใบพัดแล้วเงียบลงเยอะเลย${c.cp} มีขนพันอยู่จริง ๆ`]);
    return t;
  },
};

T.gan = {
  topic: "gan-charger-port-split", ch: ["line", "website", "marketplace"],
  build(c) {
    const t = [["c", `หัวชาร์จ GaN 65W ที่ซื้อไป เสียบชาร์จโน้ตบุ๊กพร้อมมือถือแล้วโน้ตบุ๊กชาร์จช้ามาก${c.cp} บางทีขึ้นว่าหัวชาร์จกำลังไฟไม่พอด้วย ของเสียหรือเปล่า${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `พอร์ต USB-C ของหัวชาร์จจ่ายไฟได้ 65W เสมอไม่ว่าจะเสียบกี่พอร์ต${c.ap} ถ้าชาร์จช้าแปลว่าสายชาร์จเสีย แนะนำให้เปลี่ยนสายใหม่${c.ap}`]);
      return t;
    }
    t.push(["a", `หัวชาร์จ GaN 65W 2 พอร์ต จะแบ่งกำลังไฟเมื่อใช้ 2 พอร์ตพร้อมกัน ตอนนั้นพอร์ต USB-C จ่ายได้สูงสุด 45W${c.ap} โน้ตบุ๊กที่ต้องการไฟมากกว่านั้นจึงชาร์จช้าหรือขึ้นเตือนว่ากำลังไฟไม่พอ ซึ่งไม่ใช่อาการเสีย${c.ap}`]);
    t.push(["a", `ถ้าต้องการชาร์จโน้ตบุ๊กให้เร็ว ให้เสียบเฉพาะพอร์ต USB-C พอร์ตเดียว จะได้กำลังไฟเต็ม 65W${c.ap} และใช้สาย USB-C ที่รองรับ 60 วัตต์ขึ้นไป${c.ap}`]);
    if (chance(0.5)) t.push(["c", `ถอดมือถือออกแล้วชาร์จเร็วขึ้นจริง${c.cp}`]);
    return t;
  },
};

T.linen = {
  topic: "linen-shirt-shrinkage", ch: ["line", "website", "marketplace"],
  build(c) {
    const t = [["c", `เสื้อเชิ้ตลินินแขนยาวที่สั่งไป ซักครั้งแรกแล้วรู้สึกว่าหดลงนิดนึง${c.cp} แบบนี้ปกติไหม แล้วถ้าจะสั่งอีกตัวควรเลือกไซซ์ยังไงดี${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ผ้าลินินไม่หดตัวเลย${c.ap} ถ้าซักแล้วหดแปลว่าสินค้ามีปัญหา ส่งรูปมาเพื่อขอคืนสินค้าได้เลย${c.ap}`]);
      return t;
    }
    t.push(["a", `เสื้อเชิ้ตลินินแขนยาวอาจหดตัวประมาณ 2–3% หลังซักครั้งแรก ส่วนใหญ่หดที่ความยาวตัวเสื้อ เป็นธรรมชาติของผ้าลินินผสมฝ้าย${c.ap} หลังจากครั้งแรกจะไม่หดเพิ่มอีกมาก${c.ap}`]);
    t.push(["a", `แนะนำให้ซักน้ำเย็น ตากในที่ร่ม และไม่อบผ้าด้วยความร้อน จะช่วยลดการหดตัวได้${c.ap} ถ้าวัดตัวแล้วอยู่ระหว่าง 2 ไซซ์ แนะนำให้เผื่อไซซ์ขึ้น 1 ไซซ์สำหรับเสื้อเชิ้ตลินิน${c.ap}`]);
    return t;
  },
};

T.earbuds = {
  topic: "earbuds-one-side", ch: ["line", "website", "marketplace"],
  build(c) {
    const side = pick(["ซ้าย", "ขวา"]);
    const t = [["c", `หูฟังบลูทูธไร้สาย True Wireless มีเสียงออกข้างเดียว ข้าง${side}ไม่ยอมเชื่อมต่อกับมือถือเลย${c.cp} ชาร์จเต็มแล้วด้วย ต้องทำยังไง${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ข้างที่ไม่มีเสียงน่าจะแบตหมด${c.ap} ให้ชาร์จในเคสต่ออีก 2 ชั่วโมง แล้วลองใหม่${c.ap}`]);
      t.push(["c", `ชาร์จแล้วก็ยังได้ยินข้างเดียว${c.cp}`]);
      t.push(["a", `ถ้ายังเป็นอยู่ส่งเคลมได้เลย${c.ap}`]);
      return t;
    }
    t.push(["a", `อาการหูฟังเชื่อมต่อแค่ข้างเดียว ส่วนใหญ่แก้ได้ด้วยการรีเซ็ตการจับคู่ของหูฟังทั้งสองข้าง${c.ap} เริ่มจากลบชื่อหูฟังออกจากเมนูบลูทูธของมือถือก่อน${c.ap}`]);
    t.push(["a", `จากนั้นวางหูฟังทั้งสองข้างในเคสแล้วเปิดฝาไว้ ใช้นิ้วแตะค้างที่ปุ่มสัมผัสของหูฟังทั้งสองข้างพร้อมกัน 10 วินาทีจนไฟกะพริบ แล้วจับคู่กับมือถือใหม่${c.ap} ถ้ารีเซ็ตแล้วยังได้ยินข้างเดียว เคลมประกัน 6 เดือนได้${c.ap}`]);
    if (chance(0.6)) t.push(["c", `รีเซ็ตแล้วได้ยินสองข้างแล้ว${c.cp}`]);
    return t;
  },
};

T.express17 = {
  topic: "express-first-scan-next-morning", ch: ["line", "website"],
  build(c) {
    const t = [["c", `${c.ref(1)}เลือกส่งด่วนจี๋ เลขพัสดุ ${c.track("express")} ${c.cp} เช็กในเว็บขนส่งขึ้นว่ารอรับเข้าระบบตั้งแต่เมื่อวานเย็น ของจะมาทันวันนี้ไหม${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `สถานะรอรับเข้าระบบแปลว่าร้านยังไม่ได้ส่งพัสดุให้ขนส่ง${c.ap} เดี๋ยวแอดมินแจ้งคลังให้เร่งส่งออกวันนี้${c.ap}`]);
      return t;
    }
    t.push(["a", `ด่วนจี๋เข้ามารับพัสดุที่คลังของร้านวันละรอบเวลา 17:00 น.${c.ap} พัสดุที่รับไปตอนเย็นจะถูกสแกนเข้าระบบของด่วนจี๋ครั้งแรกในเช้าวันถัดไป ระหว่างนั้นสถานะจะขึ้นว่ารอรับเข้าระบบ ซึ่งเป็นเรื่องปกติ${c.ap}`]);
    t.push(["a", `พัสดุยังส่งถึงตามรอบส่งด่วนวันถัดไปตามปกติ${c.ap} ถ้าสายของวันนี้สถานะยังไม่ขยับ ทักมาได้อีกครั้ง${c.ap}`]);
    if (chance(0.5)) t.push(["c", `ตอนนี้ขึ้นว่ากำลังนำส่งแล้ว${c.cp}`]);
    return t;
  },
};

T.dryer = {
  topic: "hairdryer-overheat-cutout", ch: ["line", "website", "marketplace"],
  build(c) {
    const t = [["c", `ไดร์เป่าผม 1,600 วัตต์ด้ามพับได้ ใช้ไปได้สัก ${int(3, 8)} นาทีแล้วเครื่องดับไปเอง${c.cp} ทิ้งไว้สักพักกดเปิดใหม่ก็ติด แต่เป็นแบบนี้ทุกครั้ง เครื่องเสียหรือเปล่า${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `เครื่องดับเองระหว่างใช้แปลว่ามอเตอร์เสีย${c.ap} ให้หยุดใช้แล้วแจ้งเคลมเปลี่ยนเครื่องได้เลย${c.ap}`]);
      return t;
    }
    t.push(["a", `ไดร์เป่าผมรุ่นนี้มีระบบตัดการทำงานเมื่อร้อนเกิน เพื่อป้องกันเครื่องไหม้${c.ap} สาเหตุที่พบบ่อยคือฝุ่นหรือเส้นผมอุดตะแกรงกรองที่ฝาหลัง ทำให้ลมเข้าไม่พอและเครื่องร้อนเร็ว${c.ap}`]);
    t.push(["a", `ให้ถอดปลั๊ก บิดฝาหลังออกมาทำความสะอาดตะแกรง แล้วพักเครื่องประมาณ 10 นาทีก่อนใช้ใหม่${c.ap} ถ้าทำความสะอาดแล้วยังตัดการทำงานบ่อย แจ้งเคลมประกันพร้อมวิดีโออาการได้${c.ap}`]);
    if (chance(0.5)) t.push(["c", `เปิดฝาหลังดูมีฝุ่นเต็มเลย${c.cp} ล้างแล้วใช้ได้ปกติ`]);
    return t;
  },
};

// ----- shipping -----

T.freeship = {
  topic: "free-shipping-minimum", ch: ["line", "website"], win: changeWindow(CHANGE.freeShipping),
  build(c) {
    const cart = pick([560, 620, 650, 680]);
    const t = [["c", `ตอนนี้ในตะกร้ามีของประมาณ ${cart} บาท${c.cp} ต้องซื้อครบเท่าไหร่ถึงจะส่งฟรี${c.cq}`]];
    if (c.q === "outdated") {
      t.push(["a", `ส่งแบบธรรมดาฟรีเมื่อยอดสินค้าหลังหักส่วนลดตั้งแต่ 599 บาท สำหรับคำสั่งซื้อบนเว็บไซต์และ LINE OA${c.ap} ยอดนี้ไม่รวมค่าส่งและค่าธรรมเนียมเก็บเงินปลายทาง${c.ap}`]);
      t.push(["c", `ถ้าอย่างนั้นตอนนี้ก็ได้ส่งฟรีแล้วใช่ไหม${c.cq}`]);
      t.push(["a", `ใช่${c.ap} ยอดเกิน 599 บาทแล้วได้ส่งฟรีแบบธรรมดา${c.ap}`]);
      return t;
    }
    if (c.q === "wrong") {
      t.push(["a", `ส่งแบบธรรมดาฟรีเมื่อยอดตั้งแต่ 699 บาท${c.ap} ถ้ายอดยังไม่ถึง สั่งเพิ่มเป็นอีกคำสั่งซื้อได้ ระบบจะรวมยอดทุกคำสั่งซื้อของวันเดียวกันให้ถึงส่งฟรี${c.ap}`]);
      return t;
    }
    t.push(["a", `ส่งแบบธรรมดาฟรีเมื่อยอดสินค้าหลังหักส่วนลดตั้งแต่ 699 บาท สำหรับคำสั่งซื้อบนเว็บไซต์และ LINE OA${c.ap} ยอดนี้ไม่รวมค่าส่ง ค่าห่อของขวัญ และค่าธรรมเนียมเก็บเงินปลายทาง${c.ap}`]);
    t.push(["a", `ยอดส่งฟรีคิดแยกตามคำสั่งซื้อ หลายคำสั่งซื้อรวมยอดกันไม่ได้${c.ap} ส่วนสมาชิกระดับ Silver และ Gold ส่งแบบธรรมดาฟรีทุกคำสั่งซื้อโดยไม่มียอดขั้นต่ำ${c.ap}`]);
    return t;
  },
};

T.carrier = {
  topic: "standard-shipping-carrier", ch: ["line", "website"], win: changeWindow(CHANGE.carrier),
  build(c) {
    const t = [["c", `ส่งแบบธรรมดาของร้านใช้ขนส่งเจ้าไหน ค่าส่งเท่าไหร่${c.cq} แล้วตามพัสดุได้ที่ไหน${c.cq}`]];
    if (c.q === "outdated") {
      t.push(["a", `ส่งแบบธรรมดาใช้ขนส่งพัสดุทันใจ ค่าส่ง 50 บาทต่อคำสั่งซื้อ${c.ap} เลขพัสดุขึ้นต้นด้วย PT ตามด้วยตัวเลข 9 หลัก ติดตามได้ที่ tanjai.example หรือ www.baitoey.example/track${c.ap}`]);
      return t;
    }
    t.push(["a", `ส่งแบบธรรมดาใช้ขนส่งส่งไวเอ็กซ์เพรส ค่าส่ง 45 บาทต่อคำสั่งซื้อ ครอบคลุมน้ำหนักรวมไม่เกิน 10 กก.${c.ap} ส่วนที่เกินคิดเพิ่มกิโลกรัมละ 15 บาท${c.ap}`]);
    t.push(["a", `เลขพัสดุของส่งไวเอ็กซ์เพรสขึ้นต้นด้วย SW ตามด้วยตัวเลข 9 หลักและ TH ติดตามได้ที่ songwai.example หรือที่ www.baitoey.example/track โดยใส่หมายเลขคำสั่งซื้อกับเบอร์โทรที่ใช้สั่ง${c.ap}`]);
    return t;
  },
};

T.expressup = {
  topic: "express-with-free-shipping", ch: ["line", "website"],
  win: (q) => (q === "outdated" ? [CHANGE.freeShipping, prevDay(CHANGE.carrier)] : onOrAfter(CHANGE.carrier)),
  build(c) {
    const t = [["c", `ยอดสั่งเกินขั้นต่ำส่งฟรีแล้ว${c.cp} ถ้าอยากเปลี่ยนเป็นส่งด่วนจี๋ต้องจ่ายเพิ่มเท่าไหร่${c.cq} บ้านอยู่${pick(["นนทบุรี", "ปทุมธานี", "สมุทรปราการ", "บางนา"])}${c.cp}`]];
    const extra = c.q === "outdated" ? 40 : 45;
    t.push(["a", `คำสั่งซื้อที่ได้ส่งฟรีแบบธรรมดา ถ้าเลือกด่วนจี๋ จ่ายเพิ่มเพียง ${extra} บาท${c.ap} ด่วนจี๋ส่งเฉพาะกรุงเทพฯ นนทบุรี ปทุมธานี และสมุทรปราการ${c.ap}`]);
    t.push(["a", `ชำระเงินก่อน 11:00 น. วันจันทร์–เสาร์ ส่งถึงในวันทำการถัดไป${c.ap} คำสั่งซื้อที่ชำระวันเสาร์จะถึงวันจันทร์ เพราะด่วนจี๋ไม่นำส่งวันอาทิตย์${c.ap}`]);
    return t;
  },
};

const REGIONS = [
  ["เชียงใหม่", "ภาคเหนือ ภาคตะวันออกเฉียงเหนือ และภาคใต้", "2–4"], ["ขอนแก่น", "ภาคเหนือ ภาคตะวันออกเฉียงเหนือ และภาคใต้", "2–4"],
  ["สงขลา", "ภาคเหนือ ภาคตะวันออกเฉียงเหนือ และภาคใต้", "2–4"], ["ชลบุรี", "ภาคกลาง ภาคตะวันออก และภาคตะวันตก", "2–3"],
  ["ราชบุรี", "ภาคกลาง ภาคตะวันออก และภาคตะวันตก", "2–3"], ["นนทบุรี", "กรุงเทพฯ และปริมณฑล", "1–2"],
];
T.deliverytime = {
  topic: "delivery-time-by-region", ch: ["line", "website", "marketplace"],
  build(c) {
    const [prov, region, days] = pick(REGIONS);
    const t = [["c", `${c.ref(1)}สั่งไปเมื่อวาน ส่งไป${prov}${c.cp} ปกติส่งแบบธรรมดาไป${prov}ใช้เวลากี่วันถึง${c.cq}`]];
    t.push(["a", `คำสั่งซื้อ ${c.refId} ส่งให้ขนส่งแล้ว เลขพัสดุ ${c.track()} ${c.ap}`]);
    if (c.q === "wrong") {
      t.push(["a", `ส่งแบบธรรมดาทุกจังหวัดถึงภายใน 1–2 วันทำการ${c.ap} ถ้าพรุ่งนี้ยังไม่ได้รับ แจ้งเปิดเรื่องพัสดุหายได้เลย${c.ap}`]);
      return t;
    }
    t.push(["a", `ส่งแบบธรรมดาไป${region} ใช้เวลา ${days} วันทำการนับจากวันที่ส่งให้ขนส่ง${c.ap} คำสั่งซื้อที่ชำระเงินก่อน 13:00 น. ส่งให้ขนส่งภายในวันเดียวกัน ส่วนที่ชำระหลัง 13:00 น. ส่งในวันทำการถัดไปของคลัง${c.ap}`]);
    t.push(["a", `คลังสินค้าทำงานวันจันทร์–เสาร์ ปิดวันอาทิตย์และวันหยุดนักขัตฤกษ์${c.ap} ช่วงแคมเปญใหญ่และวันหยุดยาวอาจช้ากว่าปกติ 1–2 วัน${c.ap}`]);
    return t;
  },
};

T.trackstuck = {
  topic: "tracking-not-updating", ch: ["line", "website", "marketplace"],
  build(c) {
    const t = [["c", `${c.ref(2)}ได้เลขพัสดุ ${c.track()} มาตั้งแต่${c.ago()} แต่กดเช็กแล้วยังไม่มีข้อมูลอะไรเลย${c.cp} ของหายหรือเปล่า${c.cq}`]];
    t.push(["a", `หลังร้านส่งพัสดุให้ขนส่ง ระบบของขนส่งอาจยังไม่แสดงข้อมูลได้นานถึง 24 ชั่วโมง ซึ่งเป็นเรื่องปกติ${c.ap} ถ้าสถานะไม่เปลี่ยนเกิน 3 วันทำการ แจ้งแอดมินพร้อมหมายเลขคำสั่งซื้อ ร้านจะสอบถามขนส่งและแจ้งผลภายใน 2 วันทำการ${c.ap}`]);
    t.push(["a", `คำสั่งซื้อ ${c.refId} ส่งออกจากคลังเมื่อ ${c.day(1)} ${c.ap}`]);
    return t;
  },
};

T.remote = {
  topic: "remote-area-delivery", ch: ["line", "website"],
  build(c) {
    const { island, text } = c.wantPii ? c.islandAddr() : { island: pick(ISLAND_AREAS)[4], text: null };
    const t = [["c", `บ้านอยู่${island}${c.cp} ${text ? `ที่อยู่คือ ${text} ${c.cp} ` : ""}ส่งได้ไหม แล้วถ้าซื้อครบส่งฟรี ค่าส่งยังต้องจ่ายเพิ่มอะไรไหม${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ส่งได้${c.ap} ถ้ายอดถึงเกณฑ์ส่งฟรี ไม่ต้องจ่ายค่าส่งเพิ่มเลย รวมพื้นที่บนเกาะด้วย${c.ap}`]);
      return t;
    }
    t.push(["a", `ส่งได้${c.ap} ที่อยู่บนเกาะ เช่น เกาะสมุย เกาะพะงัน เกาะเต่า เกาะช้าง และเกาะลันตา เป็นพื้นที่ห่างไกล มีค่าส่งเพิ่ม 50 บาทต่อคำสั่งซื้อ${c.ap} ส่งฟรีและคูปองส่งฟรีไม่ครอบคลุมค่านี้${c.ap}`]);
    t.push(["a", `พื้นที่ห่างไกลส่งได้เฉพาะแบบธรรมดา ใช้เวลาเพิ่มจากปกติอีก 1–3 วัน และยังใช้เก็บเงินปลายทางได้${c.ap} ระบบตรวจพื้นที่จากรหัสไปรษณีย์ในหน้าชำระเงินให้อัตโนมัติ${c.ap}`]);
    return t;
  },
};

T.bulky = {
  topic: "bulky-item-shipping", ch: ["line", "website"],
  build(c) {
    const item = pick(["กระเป๋าเดินทาง 24 นิ้ว", "ชั้นวางของเหล็ก 4 ชั้น"]);
    const t = [["c", `จะสั่ง${item}พร้อมของชิ้นเล็กอีก 2–3 อย่าง${c.cp} ยอดเกินส่งฟรีแล้ว ทำไมหน้าชำระเงินยังมีค่าส่งเพิ่ม${c.cq}`]];
    t.push(["a", `${item}เป็นสินค้าชิ้นใหญ่ มีค่าส่งเพิ่มชิ้นละ 100 บาท และส่งฟรีไม่ครอบคลุมค่านี้${c.ap} สินค้าชิ้นใหญ่ส่งได้เฉพาะแบบธรรมดา ใช้เวลาเพิ่มอีก 1–2 วัน${c.ap}`]);
    t.push(["a", `สินค้าชิ้นใหญ่แยกส่งเป็นพัสดุของตัวเอง สินค้าอื่นในคำสั่งซื้อเดียวกันอาจมาถึงก่อน และจะมีเลขพัสดุมากกว่า 1 เลขในหน้าคำสั่งซื้อ${c.ap} สินค้าชิ้นใหญ่ห่อของขวัญไม่ได้${c.ap}`]);
    return t;
  },
};

T.sameday = {
  topic: "same-day-delivery", ch: ["line", "website"],
  build(c) {
    const where = c.wantPii ? `ที่อยู่ ${c.addr("bkk")} ${c.cp} ` : `บ้านอยู่${pick(["ลาดพร้าว", "บางกะปิ", "พระราม 9", "บางแค"])}${c.cp} `;
    const t = [["c", `อยากได้ของวันนี้เลย${c.cp} ${where}มีส่งด่วนภายในวันไหม${c.cq} ขอเก็บเงินปลายทางได้หรือเปล่า${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ม้าเร็วเดลิเวอรี่ส่งด่วนภายในวันได้ทั้งกรุงเทพฯ และปริมณฑล ค่าส่ง 150 บาท${c.ap} ใช้เก็บเงินปลายทางได้ตามปกติ${c.ap}`]);
      return t;
    }
    t.push(["a", `ส่งด่วนภายในวันใช้ม้าเร็วเดลิเวอรี่ ส่งเฉพาะในกรุงเทพฯ ค่าส่ง 150 บาท${c.ap} ต้องชำระเงินก่อน 12:00 น. วันจันทร์–เสาร์ แล้วจะส่งถึงภายใน 20:00 น. ของวันเดียวกัน${c.ap}`]);
    t.push(["a", `ม้าเร็วเดลิเวอรี่ใช้เก็บเงินปลายทางไม่ได้ ไม่รับสินค้าชิ้นใหญ่ และไม่มีส่วนลดค่าส่งแม้คำสั่งซื้อจะได้ส่งฟรี${c.ap} ถ้าอยู่นนทบุรี ปทุมธานี หรือสมุทรปราการ เลือกด่วนจี๋ส่งถึงวันทำการถัดไปได้${c.ap}`]);
    return t;
  },
};

T.expresslate = {
  topic: "express-late-credit", ch: ["line", "website"],
  build(c) {
    const t = [["c", `${c.ref(2)}จ่ายค่าส่งด่วนจี๋ไป แต่ของมาถึงช้ากว่ากำหนดไป 1 วัน${c.cp} แบบนี้ขอคืนค่าส่งได้ไหม${c.cq}`]];
    t.push(["a", `ถ้าด่วนจี๋ไม่ถึงในวันทำการถัดไปเพราะความล่าช้าของขนส่ง ร้านคืนส่วนต่างค่าส่ง 45 บาทเป็นเครดิตร้าน${c.ap} ต้องแจ้งภายใน 7 วันหลังได้รับสินค้า กรณีผู้รับไม่อยู่หรือที่อยู่ผิดไม่ได้รับคืน${c.ap}`]);
    t.push(["a", `ตรวจแล้วคำสั่งซื้อ ${c.refId} ล่าช้าจากขนส่ง เครดิตเข้าบัญชีให้แล้ว${c.ap}`]);
    return t;
  },
};

T.sunday = {
  topic: "warehouse-closed-days", ch: ["line", "website"],
  build(c) {
    const t = [["c", `ถ้าสั่งและจ่ายเงินวันอาทิตย์ ร้านจะส่งของวันไหน${c.cq}`]];
    t.push(["a", `คลังสินค้าแพ็กและส่งของวันจันทร์–เสาร์ ปิดวันอาทิตย์และวันหยุดนักขัตฤกษ์${c.ap} คำสั่งซื้อที่ชำระในวันปิดทำการจะส่งในวันทำการถัดไปของคลัง แต่ยังสั่งซื้อ ชำระเงิน และคุยกับแอดมินได้ตามปกติ${c.ap}`]);
    t.push(["a", `วันปิดทำการเพิ่มเติมจะประกาศบนหน้าแรกของเว็บไซต์และใน LINE OA ล่วงหน้าอย่างน้อย 7 วัน${c.ap}`]);
    return t;
  },
};

T.failed = {
  topic: "failed-delivery-attempts", ch: ["line", "website", "marketplace"],
  build(c) {
    const t = [["c", `${c.ref(3)}ขนส่งโทรมาตอนไม่อยู่บ้าน แล้วสถานะขึ้นว่าจัดส่งไม่สำเร็จ${c.cp} ขนส่งจะมาส่งอีกไหม${c.cq}${c.wantPii ? ` ที่อยู่จัดส่งคือ ${c.addr()} เบอร์ที่ติดต่อได้ตอนนี้คือ ${c.mobile()} ${c.cp}` : ""}`]];
    if (c.q === "wrong") {
      t.push(["a", `ขนส่งจะนำส่งซ้ำให้อีก 3 ครั้ง${c.ap} ถ้ายังไม่มีคนรับ พัสดุจะถูกเก็บที่สาขา 14 วัน${c.ap}`]);
      return t;
    }
    t.push(["a", `ถ้าติดต่อผู้รับไม่ได้หรือไม่มีคนรับ ขนส่งจะนำส่งซ้ำอีก 1 ครั้ง รวมเป็น 2 ครั้ง${c.ap} หลังนำส่งไม่สำเร็จ 2 ครั้ง พัสดุจะถูกเก็บที่สาขาของขนส่ง 3 วัน ถ้ายังไม่มีการรับ พัสดุจะถูกส่งกลับมาที่ร้าน${c.ap}`]);
    t.push(["a", `แอดมินแจ้งขนส่งให้โทรเบอร์ที่ให้มาก่อนนำส่งรอบถัดไปแล้ว${c.ap}`]);
    return t;
  },
};

T.returned = {
  topic: "returned-parcel-options", ch: ["line", "website"], win: () => onOrAfter(CHANGE.carrier),
  build(c) {
    const t = [["c", `${c.ref(10)}ได้ SMS ว่าพัสดุตีกลับไปที่ร้านแล้ว เพราะช่วงนั้นไปต่างจังหวัด${c.cp} ตอนนี้ต้องทำยังไง จะได้ของไหม${c.cq}`]];
    t.push(["a", `เมื่อพัสดุกลับถึงร้าน เลือกได้ 2 ทาง คือ ส่งใหม่โดยชำระค่าส่งใหม่ตามขนส่งที่เลือก เช่น ส่งแบบธรรมดา 45 บาท แม้คำสั่งซื้อเดิมจะได้ส่งฟรี${c.ap} หรือยกเลิกคำสั่งซื้อแล้วรับเงินคืนหลังหักค่าส่งขาไปและขากลับรวม 90 บาท${c.ap}`]);
    t.push(["a", `ต้องแจ้งเลือกภายใน 7 วันหลังร้านติดต่อ ถ้าไม่ได้รับการติดต่อกลับ ร้านจะยกเลิกและคืนเงินให้อัตโนมัติ${c.ap}`]);
    t.push(["c", `ขอส่งใหม่${c.cp} ${c.wantPii ? `ที่อยู่เดิม ${c.recipient(c.cust)} ${c.cp}` : ""}`]);
    t.push(["a", `รับเรื่องส่งใหม่ของคำสั่งซื้อ ${c.refId} แล้ว${c.ap} ลิงก์ชำระค่าส่งส่งไปในแชตนี้แล้ว${c.ap}`]);
    return t;
  },
};

T.addrchange = {
  topic: "change-shipping-address", ch: ["line", "line", "website"],
  build(c) {
    const t = [["c", `${c.ref(0)}เพิ่งสั่งไปเมื่อกี้ แต่ใส่ที่อยู่เก่าไป${c.cp} ขอเปลี่ยนที่อยู่จัดส่งได้ไหม${c.cq}${c.wantPii ? ` ที่อยู่ใหม่คือ ${c.addr()} ${c.cp}` : ""}`]];
    if (c.q === "wrong") {
      t.push(["a", `เปลี่ยนได้ทุกสถานะ${c.ap} ถึงพัสดุจะส่งออกไปแล้ว แอดมินก็แจ้งขนส่งให้เปลี่ยนปลายทางให้ได้${c.ap}`]);
      return t;
    }
    t.push(["a", `เปลี่ยนที่อยู่ได้เมื่อคำสั่งซื้ออยู่ในสถานะรอชำระเงินหรือชำระเงินแล้ว${c.ap} คำสั่งซื้อบนเว็บไซต์แก้เองได้ที่ บัญชีของฉัน › คำสั่งซื้อของฉัน › แก้ไขที่อยู่ ส่วนคำสั่งซื้อจาก LINE OA หรือสั่งแบบไม่เป็นสมาชิก แอดมินแก้ให้ในแชต${c.ap}`]);
    t.push(["a", `เมื่อคำสั่งซื้อเข้าสถานะกำลังแพ็กหรือส่งมอบให้ขนส่งแล้ว จะเปลี่ยนที่อยู่ไม่ได้${c.ap} ถ้าที่อยู่ใหม่อยู่ในพื้นที่ห่างไกลหรือทำให้ค่าส่งเปลี่ยน ต้องชำระส่วนต่างก่อนร้านแพ็กของ${c.ap}`]);
    t.push(["a", `แก้ที่อยู่ของคำสั่งซื้อ ${c.refId} ให้แล้ว${c.ap}`]);
    return t;
  },
};

T.notreceived = {
  topic: "delivered-but-not-received", ch: ["line", "website"],
  build(c) {
    const t = [["c", `${c.ref(3)}สถานะขึ้นว่าจัดส่งสำเร็จตั้งแต่${c.ago()} แต่ยังไม่ได้รับของเลย${c.cp}${c.wantPii ? ` ที่อยู่ที่ให้ส่งคือ ${c.addr()} ${c.cp}` : ""} ต้องทำยังไง${c.cq}`]];
    t.push(["a", `แนะนำให้ตรวจกับคนในบ้าน เพื่อนบ้าน ป้อมยาม นิติบุคคลอาคาร หรือจุดวางพัสดุหน้าบ้านก่อน${c.ap} และดูชื่อผู้รับในหน้าติดตามพัสดุของขนส่ง ซึ่งบางครั้งแสดงชื่อคนที่รับแทน${c.ap}`]);
    t.push(["a", `ถ้ายังไม่พบ แจ้งแอดมินภายใน 3 วันนับจากวันที่สถานะเป็นจัดส่งสำเร็จ ร้านจะเปิดเรื่องตรวจสอบกับขนส่ง ขอหลักฐานการนำส่ง และแจ้งผลภายใน 5 วันทำการ${c.ap} ถ้าขนส่งยืนยันว่าพัสดุสูญหาย ร้านส่งสินค้าใหม่ให้ฟรีหรือคืนเงินเต็มจำนวนตามที่เลือก${c.ap}`]);
    t.push(["a", `เปิดเรื่องตรวจสอบคำสั่งซื้อ ${c.refId} กับขนส่งให้แล้ว${c.ap}`]);
    return t;
  },
};

// ----- ordering -----

T.cancel = {
  topic: "cancel-order", ch: ["line", "website"],
  build(c) {
    const t = [["c", `${c.ref(0)}จ่ายเงินไปแล้ว แต่เปลี่ยนใจไม่อยากได้แล้ว${c.cp} ยกเลิกได้ไหม เงินจะได้คืนครบหรือเปล่า${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ยกเลิกได้จนกว่าพัสดุจะส่งถึง${c.ap} ถ้าของส่งออกไปแล้วก็ปฏิเสธรับพัสดุได้เลย ร้านคืนเงินให้เต็มจำนวน${c.ap}`]);
      return t;
    }
    t.push(["a", `ยกเลิกเองได้เมื่อคำสั่งซื้ออยู่ในสถานะรอชำระเงินหรือชำระเงินแล้ว ที่ บัญชีของฉัน › คำสั่งซื้อของฉัน › ยกเลิกคำสั่งซื้อ หรือแจ้งแอดมินพร้อมหมายเลขคำสั่งซื้อสำหรับคำสั่งซื้อจาก LINE OA${c.ap} คำสั่งซื้อที่ชำระแล้วและยกเลิกก่อนจัดส่ง ได้เงินคืนเต็มจำนวนรวมค่าส่ง${c.ap}`]);
    t.push(["a", `เมื่อเข้าสถานะกำลังแพ็กแล้วจะยกเลิกไม่ได้ ต้องรอรับสินค้าแล้วยื่นคืนตามเงื่อนไขการคืนสินค้า ซึ่งลูกค้าชำระค่าส่งคืนเอง${c.ap}`]);
    t.push(["a", `คำสั่งซื้อ ${c.refId} ยังอยู่ในสถานะชำระเงินแล้ว ยกเลิกให้เรียบร้อยแล้ว${c.ap}`]);
    return t;
  },
};

T.additem = {
  topic: "add-item-to-order", ch: ["line", "website"],
  build(c) {
    const t = [["c", `${c.ref(0)}ลืมใส่${pick(["ถุงเท้า", "สายชาร์จ", "ขนมแมว", "สำลี"])}ไปอีกอย่าง${c.cp} เพิ่มของเข้าออเดอร์เดิมได้ไหม จะได้ไม่ต้องเสียค่าส่งสองรอบ${c.cq}`]];
    t.push(["a", `เพิ่มสินค้าในคำสั่งซื้อเดิมไม่ได้${c.ap} ต้องสั่งเป็นคำสั่งซื้อใหม่ ร้านไม่รวมหลายคำสั่งซื้อเป็นพัสดุเดียว${c.ap}`]);
    t.push(["a", `แต่ละคำสั่งซื้อคิดค่าส่งแยกกัน และนับยอดสำหรับส่งฟรีแยกกัน${c.ap} ถ้าคำสั่งซื้อเดิมยังไม่เข้าสถานะกำลังแพ็ก จะยกเลิกแล้วสั่งใหม่รวมทุกชิ้นในคำสั่งซื้อเดียวก็ได้${c.ap}`]);
    return t;
  },
};

T.mpcoupon = {
  topic: "marketplace-coupons-points", ch: ["marketplace"],
  build(c) {
    const t = [["c", `สั่งในมะปรางมาร์เก็ต ใช้คูปองของใบเตยช็อปที่ได้จากเว็บได้ไหม${c.cq} แล้วได้คะแนนสะสมด้วยหรือเปล่า${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ใช้ได้${c.ap} กรอกรหัสคูปองในช่องหมายเหตุถึงร้านค้า แล้วแอดมินจะปรับยอดให้${c.ap}`]);
      return t;
    }
    t.push(["a", `คูปองของใบเตยช็อปใช้บนมะปรางมาร์เก็ตไม่ได้${c.ap} ใช้ได้เฉพาะคำสั่งซื้อบนเว็บไซต์และ LINE OA ส่วนบนมะปรางมาร์เก็ตใช้ส่วนลดตามที่มะปรางมาร์เก็ตแสดง${c.ap}`]);
    t.push(["a", `คำสั่งซื้อบนมะปรางมาร์เก็ตไม่ได้คะแนนสะสมของใบเตยช็อป และไม่นับยอดซื้อสำหรับระดับสมาชิก${c.ap}`]);
    return t;
  },
};

T.mpreturn = {
  topic: "marketplace-return-refund", ch: ["marketplace"],
  build(c) {
    const t = [["c", `${c.ref(9)}ได้ของแล้วแต่ไม่ถูกใจ${c.cp} ขอคืนเงินกับร้านตรงนี้ได้ไหม ร้านโอนคืนให้เลยได้หรือเปล่า${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ได้${c.ap} ส่งเลขบัญชีมาในแชตนี้ แล้วส่งของคืนมาที่ร้าน แอดมินจะโอนเงินคืนให้โดยตรงภายใน 3 วันทำการ${c.ap}`]);
      t.push(["c", `${c.wantPii ? `${pick(BANKS)} เลขบัญชี ${c.acct()} ${c.cp}` : `เดี๋ยวส่งเลขบัญชีให้${c.cp}`}`]);
      return t;
    }
    t.push(["a", `คำสั่งซื้อบนมะปรางมาร์เก็ตต้องกดขอคืนสินค้าหรือขอคืนเงินผ่านปุ่มในแอปมะปรางมาร์เก็ต ภายในระยะเวลาที่มะปรางมาร์เก็ตกำหนด${c.ap} เงินคืนจะคืนผ่านมะปรางมาร์เก็ต ร้านโอนเงินคืนให้โดยตรงไม่ได้${c.ap}`]);
    t.push(["a", `เมื่อกดคำขอในแอปแล้ว ร้านจะตรวจและตอบคำขอผ่านมะปรางมาร์เก็ต${c.ap}`]);
    return t;
  },
};

// ----- payment -----

T.paydeadline = {
  topic: "payment-deadline", ch: ["line", "website"],
  build(c) {
    const t = [["c", `สั่งของไว้แล้วเลือกโอนเงิน${c.cp} ต้องโอนภายในกี่ชั่วโมง ถ้าโอนพรุ่งนี้เย็นทันไหม${c.cq}`]];
    t.push(["a", `คำสั่งซื้อที่เลือกโอนเงินหรือพร้อมเพย์ QR ต้องชำระภายใน 24 ชั่วโมงหลังยืนยันคำสั่งซื้อ ส่วนคำสั่งซื้อจาก LINE OA นับ 24 ชั่วโมงจากเวลาที่แอดมินส่งใบสรุปคำสั่งซื้อ${c.ap} ถ้ามีสินค้าแฟลชเซลในคำสั่งซื้อ ต้องชำระภายใน 30 นาที${c.ap}`]);
    t.push(["a", `ถ้าไม่ชำระภายในเวลา ระบบจะยกเลิกอัตโนมัติและปล่อยสินค้าคืนสต็อก${c.ap} ระบบส่งแจ้งเตือนทางอีเมลและ LINE 2 ชั่วโมงก่อนถึงเวลายกเลิก${c.ap}`]);
    return t;
  },
};

T.slip = {
  topic: "bank-transfer-slip", ch: ["line", "website"],
  build(c) {
    const total = int(30, 260) * 10 + 9;
    const t = [["c", `${c.ref(0)}โอนเงินเข้าบัญชีร้านแล้ว ยอดโอน ${c.amt(total)} ${c.cp} ต้องแจ้งตรงไหน แล้วนานไหมกว่าสถานะจะเปลี่ยน${c.cq}`]];
    t.push(["a", `การโอนเงินเข้าบัญชีต้องแจ้งชำระเงินพร้อมสลิปทุกครั้ง ที่หน้า www.baitoey.example/payment-notice หรือส่งรูปสลิปพร้อมหมายเลขคำสั่งซื้อในแชต LINE OA${c.ap} ส่วนพร้อมเพย์ QR และบัตรไม่ต้องแจ้ง${c.ap}`]);
    t.push(["a", `ร้านตรวจสลิปภายใน 1 ชั่วโมงในช่วง 09:00–21:00 น. ทุกวัน สลิปที่ส่งหลัง 21:00 น. จะตรวจในเช้าวันถัดไป${c.ap} การแจ้งชำระเงินก่อนเวลายกเลิกอัตโนมัติ ถือว่าชำระทันเวลาแม้ร้านตรวจสลิปหลังจากนั้น${c.ap}`]);
    t.push(["c", `ส่งสลิปในแชตแล้ว${c.cp}`]);
    t.push(["a", `ยืนยันการชำระเงินของคำสั่งซื้อ ${c.refId} แล้ว${c.ap}`]);
    return t;
  },
};

T.codfee = {
  topic: "cod-fee-and-limit", ch: ["line", "website"], win: changeWindow(CHANGE.codFee),
  build(c) {
    const t = [["c", `เก็บเงินปลายทางมีค่าธรรมเนียมเพิ่มไหม${c.cq} ถ้ายอดได้ส่งฟรีแล้วยังต้องจ่ายหรือเปล่า${c.cq}`]];
    const fee = c.q === "outdated" ? 20 : 30;
    if (c.q === "wrong") {
      t.push(["a", `เก็บเงินปลายทางมีค่าธรรมเนียม 30 บาท${c.ap} แต่ถ้าคำสั่งซื้อได้ส่งฟรีแล้ว ไม่เก็บค่าธรรมเนียมนี้${c.ap}`]);
      return t;
    }
    t.push(["a", `เก็บเงินปลายทางมีค่าธรรมเนียม ${fee} บาทต่อคำสั่งซื้อ เก็บเพิ่มแม้คำสั่งซื้อนั้นได้ส่งฟรี${c.ap} ใช้ได้กับคำสั่งซื้อบนเว็บไซต์และ LINE OA ที่ยอดรวมหลังหักส่วนลดไม่เกิน 5,000 บาท และชำระเป็นเงินสดกับพนักงานขนส่งเท่านั้น${c.ap}`]);
    t.push(["a", `ถ้าไม่อยากเสียค่าธรรมเนียม เปลี่ยนเป็นชำระล่วงหน้าด้วยพร้อมเพย์ QR โอนเงิน หรือบัตรได้ก่อนคำสั่งซื้อเข้าสถานะกำลังแพ็ก${c.ap}`]);
    return t;
  },
};

T.codrefused = {
  topic: "cod-refusal-limit", ch: ["line", "website"],
  build(c) {
    const t = [["c", `ทำไมตอนนี้สั่งของแล้วไม่มีตัวเลือกเก็บเงินปลายทางให้เลือก${c.cq} ${c.wantPii ? `บัญชีใช้เบอร์ ${c.mobile()} ${c.cp} ` : ""}`]];
    t.push(["a", `ถ้าบัญชีหรือเบอร์โทรใดปฏิเสธรับพัสดุเก็บเงินปลายทาง 2 ครั้งภายใน 6 เดือน ระบบจะปิดตัวเลือกเก็บเงินปลายทางสำหรับบัญชีหรือเบอร์นั้นเป็นเวลา 6 เดือน${c.ap} ระหว่างนั้นยังสั่งซื้อด้วยการชำระล่วงหน้าได้ตามปกติ${c.ap}`]);
    t.push(["a", `การปฏิเสธเพราะกล่องเสียหายหนักและแจ้งร้านพร้อมรูปภายใน 3 วัน ไม่นับเป็นการปฏิเสธ${c.ap} บัญชีนี้มีการปฏิเสธพัสดุเก็บเงินปลายทางเมื่อ ${c.day(int(20, 60))} และ ${c.day(int(3, 15))} ${c.ap}`]);
    return t;
  },
};

T.dupe = {
  topic: "duplicate-transfer-refund", ch: ["line", "website"],
  build(c) {
    const total = int(40, 200) * 10 + 9;
    const t = [["c", `${c.ref(0)}เผลอโอนซ้ำสองรอบ รอบละ ${c.amt(total)} ${c.cp} ส่งสลิปทั้งสองใบให้แล้ว ขอเงินคืนได้ไหม${c.cq}`]];
    t.push(["a", `กรณีโอนซ้ำ ร้านตรวจภายใน 1 วันทำการ แล้วคืนยอดที่ซ้ำภายใน 3 วันทำการหลังได้รับชื่อธนาคาร ชื่อบัญชี และเลขที่บัญชีของผู้โอน${c.ap} ถ้าต้องการ เก็บยอดที่ซ้ำเป็นเครดิตร้านไว้ใช้ครั้งถัดไปแทนได้${c.ap}`]);
    t.push(["c", c.wantPii ? `ขอคืนเข้า${pick(BANKS)} ชื่อบัญชี ${c.full(c.cust)} เลขที่บัญชี ${c.acct()} ${c.cp}` : `ขอเป็นเครดิตร้านแล้วกัน${c.cp}`]);
    t.push(["a", `รับเรื่องคืนยอดที่ซ้ำของคำสั่งซื้อ ${c.refId} แล้ว${c.ap}`]);
    return t;
  },
};

T.carddeclined = {
  topic: "card-payment-declined", ch: ["line", "website"],
  build(c) {
    const t = [["c", `จ่ายด้วยบัตรเครดิตแล้วขึ้นว่าชำระไม่สำเร็จ ลองไป 2 รอบแล้ว${c.cp} ร้านช่วยดูได้ไหมว่าเพราะอะไร${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ส่งเลขบัตร วันหมดอายุ และรหัสหลังบัตรมาในแชตนี้ได้เลย${c.ap} เดี๋ยวแอดมินทำรายการชำระเงินให้แทน${c.ap}`]);
      return t;
    }
    t.push(["a", `สาเหตุที่พบบ่อยคือ วงเงินไม่พอ บัตรยังไม่เปิดใช้ซื้อออนไลน์ กรอกรหัส OTP ผิดหรือหมดเวลา และผู้ออกบัตรระงับรายการ${c.ap} ร้านไม่เห็นเหตุผลที่ผู้ออกบัตรปฏิเสธ จึงต้องสอบถามผู้ออกบัตรโดยตรง${c.ap}`]);
    t.push(["a", `ระหว่างนี้คำสั่งซื้อยังรอชำระเงิน และเปลี่ยนไปใช้พร้อมเพย์ QR ได้${c.ap} ร้านไม่ขอข้อมูลบัตรหรือรหัส OTP ทางแชต อีเมล หรือโทรศัพท์ไม่ว่ากรณีใด${c.ap}`]);
    return t;
  },
};

T.installment = {
  topic: "installment-payment", ch: ["line", "website"],
  build(c) {
    return [
      ["c", `เครื่องฟอกอากาศราคาค่อนข้างสูง${c.cp} ผ่อนชำระผ่านบัตรเครดิตได้ไหม${c.cq}`],
      ["a", `ใบเตยช็อปยังไม่มีบริการผ่อนชำระไม่ว่ากับบัตรใด${c.ap} บัตรเครดิตและเดบิตชำระเต็มจำนวนในหน้าชำระเงิน ตัดเงินเป็นสกุลบาท${c.ap}`],
    ];
  },
};

// ----- returns and refunds -----

T.returnwindow = {
  topic: "change-of-mind-return", ch: ["line", "website"], win: changeWindow(CHANGE.returnWindow),
  build(c) {
    const item = pick(["กาต้มน้ำไฟฟ้า", "พัดลมตั้งโต๊ะ", "กระเป๋าผ้าแคนวาส", "แก้วเก็บความเย็น", "เขียงไม้ยางพารา"]);
    const daysAgo = c.q === "outdated" ? int(9, 12) : int(2, 5);
    const t = [["c", `${c.ref(daysAgo + 3)}ได้รับ${item}เมื่อ ${c.day(daysAgo)} ${c.cp} ยังไม่ได้แกะใช้เลย แต่เปลี่ยนใจไม่อยากได้แล้ว คืนได้ภายในกี่วัน${c.cq}`]];
    if (c.q === "outdated") {
      t.push(["a", `คืนสินค้าเพราะเปลี่ยนใจได้ภายใน 14 วันหลังได้รับสินค้า${c.ap} สินค้าต้องยังไม่ผ่านการใช้งานและอยู่ในบรรจุภัณฑ์เดิม ลูกค้าเป็นผู้ชำระค่าส่งคืน${c.ap}`]);
      t.push(["a", `คำสั่งซื้อ ${c.refId} ยังอยู่ในระยะ 14 วัน ยื่นคำขอคืนสินค้าได้${c.ap}`]);
      return t;
    }
    if (c.q === "wrong") {
      t.push(["a", `คืนเพราะเปลี่ยนใจได้ภายใน 7 วัน${c.ap} ร้านส่งรหัสส่งคืนแบบร้านชำระค่าส่งให้ และคืนเงินเต็มจำนวนรวมค่าส่งขาไปด้วย${c.ap}`]);
      return t;
    }
    t.push(["a", `คำสั่งซื้อบนเว็บไซต์และ LINE OA คืนสินค้าเพราะเปลี่ยนใจได้ภายใน 7 วันนับจากวันที่สถานะเป็นจัดส่งสำเร็จ${c.ap} สินค้าต้องยังไม่ผ่านการใช้งาน อยู่ในบรรจุภัณฑ์เดิม พร้อมป้าย อุปกรณ์ คู่มือ และของแถมครบ${c.ap}`]);
    t.push(["a", `การคืนเพราะเปลี่ยนใจ ลูกค้าเป็นผู้ชำระค่าส่งคืน และร้านคืนเงินค่าสินค้าตามที่ชำระจริง ไม่คืนค่าส่งขาไปและค่าธรรมเนียมเก็บเงินปลายทาง${c.ap} ยื่นคำขอได้ที่ บัญชีของฉัน › คำสั่งซื้อของฉัน › คำขอคืนสินค้า${c.ap}`]);
    return t;
  },
};

T.refundtime = {
  topic: "refund-timeline", ch: ["line", "website"],
  build(c) {
    const method = pick(["promptpay", "card"]);
    const t = [["c", `${c.ref(8)}คืนสินค้าไปแล้ว ร้านได้รับของแล้วด้วย${c.cp} ${method === "card" ? "จ่ายด้วยบัตรเครดิต" : "จ่ายด้วยพร้อมเพย์"} เงินจะคืนภายในกี่วัน${c.cq}`]];
    t.push(["a", `บัตรเครดิตหรือเดบิตคืนเข้าบัตรใบเดิม ร้านทำรายการภายใน 3 วันทำการ และเงินเข้าบัตรภายใน 7–14 วันทำการตามรอบของผู้ออกบัตร${c.ap} พร้อมเพย์ QR และโอนเงิน ร้านโอนคืนเข้าบัญชีธนาคารภายใน 3 วันทำการหลังได้รับข้อมูลบัญชี${c.ap}`]);
    t.push(["a", `วันทำการของการคืนเงินคือวันจันทร์–ศุกร์ ไม่รวมวันหยุดนักขัตฤกษ์${c.ap} ร้านคืนเงินผ่านการโอนเข้าบัญชีธนาคารหรือคืนเข้าบัตรเท่านั้น ไม่คืนเป็นเงินสด${c.ap}`]);
    if (method === "promptpay") {
      t.push(["c", c.wantPii ? `${pick(BANKS)} ชื่อบัญชี ${c.full(c.cust)} เลขที่บัญชี ${c.acct()} ${c.cp}` : `เดี๋ยวส่งเลขบัญชีให้ในแชต${c.cp}`]);
      t.push(["a", `ได้รับข้อมูลบัญชีสำหรับคำสั่งซื้อ ${c.refId} แล้ว${c.ap}`]);
    }
    return t;
  },
};

T.exchange = {
  topic: "exchange-size-color", ch: ["line", "website"], win: () => onOrAfter(CHANGE.returnWindow),
  build(c) {
    const item = pick(["เสื้อยืดคอกลม", "กางเกงขายาวผ้ายืด", "เสื้อฮู้ดผ้าฟลีซ", "ชุดนอนผ้าฝ้าย"]);
    const t = [["c", `${item}ที่ได้ไปใส่แล้วคับไปหน่อย ยังไม่ได้ซักป้ายยังอยู่${c.cp} ขอเปลี่ยนเป็นไซซ์ใหญ่ขึ้นได้ไหม ต้องเสียค่าส่งเองหรือเปล่า${c.cq}`]];
    t.push(["a", `เปลี่ยนไซซ์หรือสีได้ภายใน 7 วันนับจากวันที่สถานะเป็นจัดส่งสำเร็จ สินค้าต้องยังไม่ซักหรือใช้งานและป้ายอยู่ครบ เปลี่ยนได้ 1 ครั้งต่อสินค้า 1 ชิ้น${c.ap} ต้องมีไซซ์ที่ต้องการในสต็อก ถ้าไม่มี เปลี่ยนเป็นการคืนเงินแทนได้${c.ap}`]);
    t.push(["a", `ยื่นคำขอคืนสินค้าบนเว็บไซต์แล้วเลือกขอเปลี่ยนไซซ์หรือสี เมื่ออนุมัติ ลูกค้าชำระค่าส่งขามา และร้านส่งชิ้นใหม่ให้ฟรีด้วยขนส่งแบบธรรมดาภายใน 2 วันทำการหลังได้รับสินค้าเดิม${c.ap}`]);
    return t;
  },
};

T.skincare = {
  topic: "skincare-opened-allergy", ch: ["line", "website", "marketplace"],
  build(c) {
    const item = pick(["เซรั่มไนอาซินาไมด์", "มอยส์เจอไรเซอร์เซราไมด์", "โทนเนอร์น้ำใบเตย", "ครีมกันแดด"]);
    const t = [["c", `ใช้${item}ไป 2 วันแล้วหน้าแดงคัน${c.cp} ขอคืนได้ไหม${c.cq}`]];
    t.push(["a", `ถ้ามีอาการแพ้ ให้หยุดใช้ทันที${c.ap} สกินแคร์และเครื่องสำอางที่เปิดซีลหรือใช้แล้วคืนไม่ได้ รวมถึงกรณีใช้แล้วแพ้หรือไม่ถูกกับผิว${c.ap}`]);
    t.push(["a", `แนะนำให้ทดสอบการแพ้ก่อนใช้ผลิตภัณฑ์ใหม่ครั้งแรกทุกครั้ง${c.ap} ถ้าได้รับสินค้าที่ชำรุด ผิดรายการ หรืออายุเหลือน้อยกว่าที่ร้านรับประกัน ยังแจ้งปัญหาได้ภายใน 3 วัน${c.ap}`]);
    return t;
  },
};

T.finalsale = {
  topic: "final-sale-no-return", ch: ["line", "website"],
  build(c) {
    const t = [["c", `เดรสลินินแขนกุดที่ซื้อตอนลดราคา ใส่แล้วไม่พอดี${c.cp} ขอเปลี่ยนไซซ์ได้ไหม${c.cq}`]];
    t.push(["a", `เดรสลินินแขนกุดเป็นสินค้า Final Sale ซึ่งงดคืนและงดเปลี่ยนไซซ์${c.ap} แต่ถ้าได้รับสินค้าชำรุด ผิดรายการ หรือเสียหาย ยังแจ้งปัญหาได้ภายใน 3 วันนับจากวันที่สถานะเป็นจัดส่งสำเร็จ${c.ap}`]);
    return t;
  },
};

// ----- receiving -----

T.missing = {
  topic: "missing-item-unboxing-video", ch: ["line", "website", "marketplace"],
  build(c) {
    const t = [["c", `${c.ref(3)}ได้ของวันนี้ แต่ในกล่องขาดไป 1 ชิ้น${c.cp} ต้องทำยังไงบ้าง ตอนแกะไม่ได้ถ่ายวิดีโอไว้${c.cq}`]];
    t.push(["a", `แจ้งของไม่ครบได้ภายใน 3 วันนับจากวันที่สถานะเป็นจัดส่งสำเร็จ พร้อมวิดีโอแกะกล่องและรูปสินค้า${c.ap} วิดีโอต้องถ่ายต่อเนื่องเป็นคลิปเดียว เริ่มจากกล่องที่ยังไม่ถูกเปิดให้เห็นใบปะหน้าพัสดุ${c.ap}`]);
    t.push(["a", `กรณีของไม่ครบหรือได้สินค้าผิดรายการ ถ้าไม่มีวิดีโอแกะกล่อง ร้านไม่สามารถอนุมัติเรื่องได้${c.ap} ก่อนแจ้งให้ตรวจก่อนว่าคำสั่งซื้อมีหลายกล่องหรือเปล่า และชิ้นเล็กอาจอยู่ใต้วัสดุกันกระแทก${c.ap}`]);
    t.push(["a", `คำสั่งซื้อ ${c.refId} ส่งเป็นกล่องเดียว${c.ap}`]);
    return t;
  },
};

T.damaged = {
  topic: "damaged-in-transit", ch: ["line", "website", "marketplace"],
  build(c) {
    const item = pick(["แก้วเก็บความเย็น", "ชุดขวดเครื่องปรุงแก้ว", "กล่องถนอมอาหารแก้ว", "น้ำผึ้งดอกลำไย"]);
    const t = [["c", `${c.ref(2)}กล่องบุบมา แกะแล้ว${item}แตก${c.cp} ถ่ายวิดีโอตอนแกะไว้แล้ว ต้องทำยังไงต่อ${c.cq}`]];
    t.push(["a", `แจ้งภายใน 3 วันผ่านแจ้งปัญหาสินค้าในหน้าคำสั่งซื้อ หรือเมนูแจ้งปัญหาใน LINE OA พร้อมรูปกล่องด้านนอกที่เห็นรอยเสียหาย วิดีโอแกะกล่อง และรูปสินค้า${c.ap} ร้านตอบผลภายใน 1 วันทำการหลังได้รับข้อมูลครบ${c.ap}`]);
    t.push(["a", `เลือกได้ระหว่างรับสินค้าชิ้นใหม่หรือรับเงินคืนเฉพาะสินค้าที่เสียหาย${c.ap} โดยทั่วไปไม่ต้องส่งสินค้าที่เสียหายคืน ยกเว้นเครื่องใช้ไฟฟ้า อุปกรณ์ไอที และกระเป๋าเดินทาง${c.ap}`]);
    return t;
  },
};

T.wrongitem = {
  topic: "wrong-item-received", ch: ["line", "website"], win: () => onOrAfter(CHANGE.carrier),
  build(c) {
    const [item, want, got] = pick([["หมวกบักเก็ต", "สีครีม", "สีดำ"], ["กระเป๋าผ้าแคนวาส", "สีเขียวใบเตย", "สีครีม"], ["แก้วเก็บความเย็น", "สีครีม", "สีเขียวใบเตย"]]);
    const t = [["c", `${c.ref(2)}สั่ง${item}${want} แต่ได้${got}มา${c.cp} ถ่ายวิดีโอแกะกล่องไว้แล้ว เปลี่ยนให้ได้ไหม${c.cq}`]];
    t.push(["a", `ได้รับสินค้าผิดรายการ แจ้งภายใน 3 วันพร้อมวิดีโอแกะกล่อง และอย่าใช้งานหรือแกะซีลสินค้าที่ได้ผิด${c.ap} เมื่ออนุมัติ ร้านส่งสินค้าที่ถูกต้องให้ฟรี และส่งรหัสส่งคืนแบบร้านชำระค่าส่งสำหรับสินค้าที่ได้ผิด${c.ap}`]);
    t.push(["a", `นำสินค้าที่ได้ผิดไปส่งที่จุดรับพัสดุของส่งไวเอ็กซ์เพรสภายใน 7 วันหลังได้รหัสส่งคืน${c.ap} ถ้าอยากเก็บสินค้าที่ได้ผิดไว้ แจ้งแอดมินได้ ถ้าราคาสูงกว่าชำระส่วนต่าง ถ้าราคาต่ำกว่าร้านคืนส่วนต่าง${c.ap}`]);
    return t;
  },
};

T.chocolate = {
  topic: "chocolate-bloom", ch: ["line", "website", "marketplace"],
  build(c) {
    const t = [["c", `ดาร์กช็อกโกแลตที่ได้มามีฝ้าสีขาว ๆ ที่ผิว${c.cp} ขึ้นราหรือเปล่า กินได้ไหม${c.cq}`]];
    t.push(["a", `ช็อกโกแลตที่ละลายระหว่างขนส่งแล้วแข็งตัวใหม่อาจมีฝ้าสีขาวบนผิว ยังรับประทานได้ตามปกติและไม่ถือเป็นสินค้าเสียหาย${c.ap} แต่ถ้าบรรจุภัณฑ์ฉีกขาดหรือช็อกโกแลตเลอะออกนอกห่อ แจ้งเป็นสินค้าเสียหายได้ภายใน 3 วัน${c.ap}`]);
    return t;
  },
};

// ----- promotions -----

T.coupons = {
  topic: "coupon-stacking", ch: ["line", "website"],
  build(c) {
    const t = [["c", `มีคูปองส่วนลด 2 ใบ ใช้พร้อมกันในออเดอร์เดียวได้ไหม${c.cq} แล้วทำไมใส่คูปองกับชุดสุดคุ้มไม่ได้${c.cq}`]];
    t.push(["a", `ใช้คูปองส่วนลดได้ 1 ใบ ร่วมกับคูปองส่งฟรีได้อีก 1 ใบต่อคำสั่งซื้อ${c.ap} คูปองใช้ไม่ได้กับสินค้าแฟลชเซล สินค้า Final Sale และชุดสุดคุ้ม และระบบไม่นับราคาสินค้าเหล่านี้รวมในยอดขั้นต่ำ${c.ap}`]);
    t.push(["a", `ยอดขั้นต่ำของคูปองคิดจากราคาสินค้าหลังราคาลด ก่อนรวมค่าส่ง${c.ap} เหตุผลที่คูปองใช้ไม่ได้จะแสดงใต้ช่องใส่คูปองในหน้าชำระเงิน${c.ap}`]);
    return t;
  },
};

T.pointsrate = {
  topic: "points-earning-rate", ch: ["line", "website"],
  win: (q) => (q === "outdated" ? [CHANGE.returnWindow, prevDay(CHANGE.pointsRate)] : onOrAfter(CHANGE.pointsRate)),
  build(c) {
    const t = [["c", `ซื้อของทุกกี่บาทถึงได้ 1 คะแนน${c.cq} แล้วคะแนนจะเข้าบัญชีเมื่อไหร่${c.cq}`]];
    const per = c.q === "outdated" ? 20 : 25;
    t.push(["a", `ทุก ${per} บาทของยอดสินค้าหลังหักส่วนลด ได้ 1 คะแนน ไม่นับค่าส่ง ค่าห่อของขวัญ และค่าธรรมเนียมเก็บเงินปลายทาง${c.ap} สมาชิกระดับ Gold ได้คะแนน 1.5 เท่า${c.ap}`]);
    t.push(["a", `คะแนนเข้าบัญชี 7 วันหลังสถานะเป็นจัดส่งสำเร็จ และ 100 คะแนนแลกเป็นส่วนลด 10 บาท${c.ap}`]);
    return t;
  },
};

T.pointscredit = {
  topic: "points-not-credited", ch: ["line", "website"], win: changeWindow(CHANGE.returnWindow),
  build(c) {
    const days = c.q === "outdated" ? 14 : 7;
    const t = [["c", `${c.ref(6)}ได้ของ${c.ago()} ทำไมคะแนนยังไม่เข้า${c.cq}`]];
    t.push(["a", `คะแนนสะสมเข้าบัญชี ${days} วันหลังสถานะคำสั่งซื้อเป็นจัดส่งสำเร็จ${c.ap} ถ้าคืนสินค้าภายในช่วงนั้น จะไม่ได้คะแนนของสินค้าที่คืน${c.ap}`]);
    t.push(["a", `ถ้าคะแนนไม่เข้าหลังครบ ${days} วัน แจ้งแอดมินพร้อมหมายเลขคำสั่งซื้อได้${c.ap}`]);
    return t;
  },
};

T.pricedrop = {
  topic: "price-drop-after-order", ch: ["line", "website"],
  build(c) {
    const t = [["c", `${c.ref(2)}เพิ่งสั่งไป วันนี้เห็นสินค้าตัวเดียวกันลดราคาลงอีก${c.cp} ขอคืนส่วนต่างได้ไหม${c.cq}`]];
    if (c.q === "wrong") {
      t.push(["a", `ได้${c.ap} ร้านคืนส่วนต่างราคาให้เป็นเครดิตร้านภายใน 7 วันหลังได้รับสินค้า${c.ap}`]);
      return t;
    }
    t.push(["a", `ร้านไม่คืนส่วนต่างราคาให้คำสั่งซื้อที่ยืนยันแล้ว${c.ap} ถ้าคำสั่งซื้อยังไม่เข้าสถานะกำลังแพ็ก ยกเลิกแล้วสั่งใหม่ในราคาใหม่ได้ เงินของคำสั่งซื้อเดิมคืนตามระยะเวลาคืนเงิน และคูปองที่ใช้จะคืนเข้าบัญชีถ้ายังไม่หมดอายุ${c.ap}`]);
    t.push(["a", `คำสั่งซื้อ ${c.refId} ยังไม่เข้าสถานะกำลังแพ็ก${c.ap}`]);
    return t;
  },
};

T.flashsale = {
  topic: "flash-sale-rules", ch: ["line", "website"],
  build(c) {
    const t = [["c", `แฟลชเซลมีวันไหนเวลาไหน${c.cq} จ่ายเก็บเงินปลายทางได้ไหม${c.cq}`]];
    t.push(["a", `แฟลชเซลมีทุกวันศุกร์ 20:00–22:00 น. เฉพาะบนเว็บไซต์ ไม่มีใน LINE OA และมะปรางมาร์เก็ต${c.ap} ซื้อได้ 1 ชิ้นต่อสินค้าต่อบัญชี และต้องเข้าสู่ระบบสมาชิก${c.ap}`]);
    t.push(["a", `ต้องชำระภายใน 30 นาทีหลังยืนยันคำสั่งซื้อ ด้วยพร้อมเพย์ QR หรือบัตรเครดิต/เดบิตเท่านั้น ใช้เก็บเงินปลายทางไม่ได้${c.ap} สินค้าแฟลชเซลงดคืนและงดเปลี่ยนเพราะเปลี่ยนใจ${c.ap}`]);
    return t;
  },
};

// ----- services -----

T.taxinvoice = {
  topic: "tax-invoice-request", ch: ["line", "line", "website", "marketplace"],
  build(c) {
    const t = [["c", `${c.ref(int(1, 4))}ขอใบกำกับภาษีเต็มรูปในนามบุคคลได้ไหม${c.cq}${c.wantPii ? ` ชื่อ ${c.full(c.cust)} เลขประจำตัวผู้เสียภาษี ${c.nid()} ที่อยู่ ${c.addr()} ${c.cp}` : ""}`]];
    if (c.q === "wrong") {
      t.push(["a", `ได้${c.ap} ขอใบกำกับภาษีย้อนหลังได้ทุกคำสั่งซื้อไม่จำกัดเดือน ร้านส่งใบกำกับภาษีตัวจริงทางไปรษณีย์ภายใน 7 วัน${c.ap}`]);
      return t;
    }
    if (c.ch === "marketplace") {
      t.push(["a", `คำสั่งซื้อบนมะปรางมาร์เก็ตขอใบกำกับภาษีทางแชตร้านในมะปรางมาร์เก็ตได้ ภายในเดือนเดียวกับวันที่ชำระเงิน${c.ap} ร้านส่งใบกำกับภาษีอิเล็กทรอนิกส์เป็นไฟล์ PDF ทางอีเมล${c.ap}`]);
    } else {
      t.push(["a", `ใบกำกับภาษีเต็มรูปขอภายหลังได้ทาง LINE OA หรืออีเมลของร้าน พร้อมหมายเลขคำสั่งซื้อ ชื่อ เลขประจำตัวผู้เสียภาษี 13 หลัก และที่อยู่ ได้ภายในเดือนปฏิทินเดียวกับวันที่ชำระเงินเท่านั้น${c.ap} ร้านออกใบกำกับภาษีให้คำสั่งซื้อที่ชำระในเดือนก่อนหน้าไม่ได้${c.ap}`]);
      t.push(["a", `ร้านส่งใบกำกับภาษีอิเล็กทรอนิกส์เป็นไฟล์ PDF ทางอีเมล ภายใน 3 วันทำการหลังสถานะเป็นจัดส่งสำเร็จ${c.ap}`]);
    }
    if (c.wantPii) t.push(["a", `รับข้อมูลใบกำกับภาษีของคำสั่งซื้อ ${c.refId} แล้ว${c.ap}`]);
    return t;
  },
};

T.giftwrap = {
  topic: "gift-wrap", ch: ["line", "website"],
  build(c) {
    const friend = c.person();
    const t = [["c", `อยากส่งของขวัญวันเกิดให้เพื่อนโดยตรง มีบริการห่อของขวัญไหม${c.cq} ไม่อยากให้ในกล่องมีราคาสินค้า${c.cp}${c.wantPii ? ` ส่งให้${c.full(friend)} ที่อยู่ ${c.addr()} เบอร์ ${c.mobile(friend.mobile)} ${c.cp}` : ""}`]];
    t.push(["a", `ห่อของขวัญ 39 บาทต่อกล่อง มีกระดาษ 3 สี คือ ครีม เขียวใบเตย และแดง ผูกริบบิ้นสีทอง${c.ap} การ์ดอวยพรฟรี เขียนข้อความได้ไม่เกิน 150 ตัวอักษร ร้านพิมพ์ข้อความลงการ์ดให้${c.ap}`]);
    t.push(["a", `ใส่ชื่อและที่อยู่ของผู้รับในช่องที่อยู่จัดส่งได้เลย พัสดุของขวัญจะไม่มีใบเสร็จหรือราคาสินค้าอยู่ในกล่อง ใบเสร็จส่งทางอีเมลให้ผู้สั่งซื้อเท่านั้น${c.ap} สินค้าชิ้นใหญ่ห่อของขวัญไม่ได้${c.ap}`]);
    return t;
  },
};

T.preorder = {
  topic: "preorder-terms", ch: ["line", "website"], win: () => onOrAfter(CHANGE.carrier),
  build(c) {
    const t = [["c", `สั่งสินค้าพรีออเดอร์พร้อมของที่มีสต็อกในออเดอร์เดียว จะส่งยังไง${c.cq} จ่ายปลายทางได้ไหม${c.cq}`]];
    t.push(["a", `สินค้าพรีออเดอร์ชำระเต็มจำนวนตอนสั่งด้วยพร้อมเพย์ QR โอนเงิน หรือบัตร ใช้เก็บเงินปลายทางไม่ได้${c.ap} ยกเลิกได้ทุกเมื่อก่อนจัดส่งและได้เงินคืนเต็มจำนวน${c.ap}`]);
    t.push(["a", `ถ้าสั่งพร้อมสินค้าที่มีของ ค่าเริ่มต้นคือรอส่งพร้อมกันทั้งคำสั่งซื้อเมื่อสินค้าพรีออเดอร์เข้า ถ้าต้องการให้ส่งสินค้าที่มีของก่อน เลือกแยกส่งในหน้าชำระเงิน ค่าส่งพัสดุที่ 2 คิดเพิ่ม 45 บาท${c.ap}`]);
    return t;
  },
};

T.warranty = {
  topic: "warranty-claim-steps", ch: ["line", "website", "marketplace"], win: () => onOrAfter(CHANGE.carrier),
  build(c) {
    const item = pick(["กาต้มน้ำไฟฟ้า", "พัดลมตั้งโต๊ะ", "เครื่องดูดฝุ่นไร้สาย", "เตารีดไอน้ำ"]);
    const t = [["c", `${c.ref(int(40, 120))}${item}ที่ซื้อไปใช้ได้ ${int(2, 5)} เดือน วันนี้เปิดไม่ติดเลย${c.cp} ยังอยู่ในประกันไหม ต้องเคลมยังไง${c.cq}`]];
    t.push(["a", `เครื่องใช้ไฟฟ้าขนาดเล็กรับประกัน 12 เดือนนับจากวันที่สถานะเป็นจัดส่งสำเร็จ ใช้หมายเลขคำสั่งซื้อเป็นหลักฐานโดยไม่ต้องมีบัตรรับประกันกระดาษ${c.ap} ยื่นเรื่องเคลมที่หน้าคำสั่งซื้อ ปุ่มแจ้งเคลมสินค้า หรือเมนูแจ้งปัญหาใน LINE OA${c.ap}`]);
    t.push(["a", `ส่งหมายเลขเครื่องจากสติกเกอร์ใต้หรือหลังตัวสินค้า อาการที่พบ และวิดีโอที่เห็นอาการเสียชัดเจน ร้านแจ้งผลพิจารณาภายใน 2 วันทำการ${c.ap} เมื่ออนุมัติ ร้านส่งรหัสส่งคืนแบบร้านชำระค่าส่ง ให้นำไปส่งที่จุดรับพัสดุของส่งไวเอ็กซ์เพรสภายใน 7 วัน${c.ap}`]);
    t.push(["a", `ศูนย์บริการใบเตยตรวจและซ่อมภายใน 14 วันทำการนับจากวันที่ได้รับสินค้า ถ้าซ่อมไม่ได้จะเปลี่ยนเป็นสินค้ารุ่นเดียวกัน${c.ap}`]);
    return t;
  },
};

T.bulk = {
  topic: "bulk-order-discount", ch: ["line", "website"],
  build(c) {
    const t = [["c", `บริษัทจะสั่งกระเป๋าผ้าแคนวาสประมาณ ${pick([30, 60, 120])} ใบไปแจกพนักงาน มีราคาพิเศษไหม${c.cq}${c.wantPii ? ` ติดต่อกลับได้ที่ ${c.email(c.cust)} หรือ ${c.mobile()} ${c.cp}` : ""}`]];
    t.push(["a", `สั่งสินค้ารายการเดียวกันตั้งแต่ 20 ชิ้น หรือยอดรวมตั้งแต่ 20,000 บาท ขอใบเสนอราคาราคาพิเศษได้${c.ap} ส่วนลดตามจำนวนคือ 20–49 ชิ้นลด 5% 50–99 ชิ้นลด 8% และตั้งแต่ 100 ชิ้นลด 10% สำหรับสินค้าราคาปกติ${c.ap}`]);
    t.push(["a", `กระเป๋าผ้าแคนวาสสกรีนโลโก้ได้ สั่งขั้นต่ำ 50 ชิ้นต่อแบบ ผลิต 15 วันทำการหลังอนุมัติแบบ${c.ap} ส่งรายละเอียดทางเมนูสั่งซื้อจำนวนมากใน LINE OA ร้านส่งใบเสนอราคาภายใน 2 วันทำการ${c.ap}`]);
    return t;
  },
};

T.scam = {
  topic: "fake-account-transfer", ch: ["line", "website"],
  build(c) {
    const scammer = c.person();
    const t = [["c", `มีเพจชื่อคล้ายใบเตยช็อปทักมาให้โอนค่าของเข้าบัญชีชื่อบุคคล${c.cp}${c.wantPii ? ` บัญชี ${pick(BANKS)} ${c.acct()} ชื่อ ${c.full(scammer)} ${c.cp}` : ""} ใช่ร้านจริงไหม${c.cq}`]];
    t.push(["a", `ไม่ใช่ร้าน${c.ap} ร้านไม่ให้โอนเงินเข้าบัญชีบุคคลไม่ว่ากรณีใด บัญชีรับเงินมีบัญชีเดียวคือธนาคารรวมใจ ชื่อบัญชี บจก. ใบเตย ไลฟ์สไตล์${c.ap}`]);
    t.push(["a", `LINE OA ของร้านมีเครื่องหมายบัญชีทางการและชื่อสะกดว่าใบเตยช็อปเท่านั้น และร้านขายบนมะปรางมาร์เก็ตเฉพาะร้านใบเตยช็อป Official${c.ap} ถ้าสงสัย ส่งลิงก์หรือภาพหน้าจอมาให้แอดมินตรวจสอบก่อนชำระเงินได้ทุกครั้ง${c.ap}`]);
    return t;
  },
};

T.lostphone = {
  topic: "account-lost-phone-number", ch: ["line", "website"],
  build(c) {
    const t = [["c", `เบอร์เก่าที่ใช้สมัครสมาชิกยกเลิกไปแล้ว แล้วจำรหัสผ่านไม่ได้${c.cp} จะเข้าบัญชีเดิมยังไง${c.cq}${c.wantPii ? ` อีเมลที่สมัครไว้คือ ${c.email(c.cust)} เบอร์ใหม่ ${c.mobile()} ${c.cp}` : ""}`]];
    t.push(["a", `กรณีใช้เบอร์เดิมไม่ได้แล้วและจำรหัสผ่านไม่ได้ ส่งอีเมลที่ลงทะเบียนในบัญชีและหมายเลขคำสั่งซื้อล่าสุดของบัญชีให้แอดมิน${c.ap} แอดมินจะยืนยันตัวตนโดยส่งลิงก์ไปที่อีเมลนั้น แล้วเปลี่ยนเบอร์ให้ภายใน 1 วันทำการ${c.ap}`]);
    t.push(["c", `${c.ref(int(20, 60))}เป็นออเดอร์ล่าสุด${c.cp}`]);
    t.push(["a", `ส่งลิงก์ยืนยันไปที่อีเมลในบัญชีแล้ว${c.ap} กดยืนยันจากอีเมลแล้วแจ้งในแชตนี้ได้เลย${c.ap}`]);
    return t;
  },
};

T.sizeguide = {
  topic: "linen-shirt-size-chart", ch: ["line", "website", "marketplace"],
  build(c) {
    const t = [["c", `เสื้อเชิ้ตลินินแขนยาวไซซ์ M รอบอกกับความยาวเท่าไหร่${c.cq} ปกติใส่เสื้อรอบอก 40 นิ้วพอดี${c.cp}`]];
    t.push(["a", `เสื้อเชิ้ตลินินแขนยาวไซซ์ M รอบอก 42 นิ้ว ยาว 29 นิ้ว ไซซ์ S รอบอก 40 นิ้ว ยาว 28 นิ้ว${c.ap} ตารางไซซ์ในหน้าสินค้าเป็นขนาดของตัวเสื้อ ไม่ใช่ขนาดตัวคน ควรเผื่ออย่างน้อย 2 นิ้วจากรอบอกจริงสำหรับเสื้อทรงปกติ${c.ap}`]);
    t.push(["a", `วิธีวัดเสื้อที่มีอยู่แล้ว ให้วางเสื้อตัวที่ใส่พอดีบนพื้นเรียบ วัดความกว้างจากใต้แขนข้างหนึ่งถึงอีกข้างแล้วคูณ 2 จะได้รอบอกของเสื้อ${c.ap}`]);
    return t;
  },
};

T.laptopcable = {
  topic: "laptop-charging-cable", ch: ["line", "website", "marketplace"],
  build(c) {
    return [
      ["c", `จะซื้อหัวชาร์จ GaN 65W ไปชาร์จโน้ตบุ๊ก ต้องใช้สายแบบไหน${c.cq} สายที่มีอยู่เป็นสายชาร์จมือถือธรรมดา${c.cp}`],
      ["a", `การชาร์จโน้ตบุ๊กด้วยหัวชาร์จ GaN 65W ต้องใช้สาย USB-C ที่รองรับ 60 วัตต์ขึ้นไป เช่น สายชาร์จ USB-C to USB-C 60W ของร้าน${c.ap} โน้ตบุ๊กต้องรองรับการชาร์จผ่าน USB-C PD ด้วย${c.ap}`],
    ];
  },
};

// ---------- plan ----------
// [template, quality, flags]. Flags: "P" = leave_pending.
// 110 good / 20 wrong / 20 outdated; 20 pending (never used as an eval source).

const PLAN = [
  // chat-only topics (data/CHAT_ONLY_TOPICS.md): ≥ 3 approved good chats and ≥ 1 wrong each
  ["satang", "good"], ["satang", "good"], ["satang", "good"], ["satang", "good"], ["satang", "good", "P"], ["satang", "wrong"],
  ["e1", "good"], ["e1", "good"], ["e1", "good"], ["e1", "good"], ["e1", "wrong"],
  ["fountain", "good"], ["fountain", "good"], ["fountain", "good"], ["fountain", "good"], ["fountain", "wrong"],
  ["gan", "good"], ["gan", "good"], ["gan", "good"], ["gan", "good"], ["gan", "wrong"],
  ["linen", "good"], ["linen", "good"], ["linen", "good"], ["linen", "good"], ["linen", "wrong"],
  ["earbuds", "good"], ["earbuds", "good"], ["earbuds", "good"], ["earbuds", "good"], ["earbuds", "good", "P"], ["earbuds", "wrong"],
  ["express17", "good"], ["express17", "good"], ["express17", "good"], ["express17", "good"], ["express17", "wrong"],
  ["dryer", "good"], ["dryer", "good"], ["dryer", "good"], ["dryer", "good"], ["dryer", "wrong"],

  // shipping
  ["freeship", "good"], ["freeship", "good", "P"], ["freeship", "outdated"], ["freeship", "outdated"], ["freeship", "outdated"],
  ["freeship", "outdated", "P"], ["freeship", "wrong"],
  ["carrier", "good"], ["carrier", "good"], ["carrier", "outdated"], ["carrier", "outdated"], ["carrier", "outdated", "P"],
  ["expressup", "good"], ["expressup", "good"], ["expressup", "outdated"], ["expressup", "outdated"],
  ["deliverytime", "good"], ["deliverytime", "good"], ["deliverytime", "good", "P"], ["deliverytime", "wrong"],
  ["trackstuck", "good"], ["trackstuck", "good"],
  ["remote", "good"], ["remote", "good"], ["remote", "good"],
  ["bulky", "good"],
  ["sameday", "good"], ["sameday", "good"], ["sameday", "wrong", "P"],
  ["expresslate", "good"],
  ["sunday", "good"],
  ["failed", "good"], ["failed", "good"], ["failed", "wrong"],
  ["returned", "good"],
  ["addrchange", "good"], ["addrchange", "good"], ["addrchange", "good"], ["addrchange", "good", "P"], ["addrchange", "wrong"],
  ["notreceived", "good"],

  // ordering
  ["cancel", "good"], ["cancel", "good"], ["cancel", "wrong", "P"],
  ["additem", "good"],
  ["mpcoupon", "good"], ["mpcoupon", "good"], ["mpcoupon", "wrong", "P"],
  ["mpreturn", "good"], ["mpreturn", "good"], ["mpreturn", "wrong"],

  // payment
  ["paydeadline", "good"],
  ["slip", "good"], ["slip", "good", "P"],
  ["codfee", "good"], ["codfee", "good"], ["codfee", "outdated"], ["codfee", "outdated"], ["codfee", "outdated"],
  ["codfee", "outdated", "P"],
  ["codrefused", "good"],
  ["dupe", "good"], ["dupe", "good"],
  ["carddeclined", "good"], ["carddeclined", "good"], ["carddeclined", "wrong"],
  ["installment", "good", "P"],

  // returns and refunds
  ["returnwindow", "good"], ["returnwindow", "good"], ["returnwindow", "outdated"], ["returnwindow", "outdated"],
  ["returnwindow", "outdated", "P"], ["returnwindow", "wrong"],
  ["refundtime", "good"], ["refundtime", "good", "P"],
  ["exchange", "good"],
  ["skincare", "good"],
  ["finalsale", "good"],

  // receiving
  ["missing", "good"], ["missing", "good"],
  ["damaged", "good"], ["damaged", "good", "P"],
  ["wrongitem", "good"],
  ["chocolate", "good"],

  // promotions
  ["coupons", "good"],
  ["pointsrate", "good"], ["pointsrate", "good"], ["pointsrate", "outdated"], ["pointsrate", "outdated"], ["pointsrate", "outdated", "P"],
  ["pointscredit", "good"], ["pointscredit", "outdated"],
  ["pricedrop", "good"], ["pricedrop", "wrong"],
  ["flashsale", "good"],

  // services, account and product questions
  ["taxinvoice", "good"], ["taxinvoice", "good"], ["taxinvoice", "good", "P"], ["taxinvoice", "wrong"],
  ["giftwrap", "good"],
  ["preorder", "good"],
  ["warranty", "good"], ["warranty", "good", "P"],
  ["bulk", "good"],
  ["scam", "good"],
  ["lostphone", "good", "P"],
  ["sizeguide", "good"],
  ["laptopcable", "good"],
];

// ---------- dates and timestamps ----------

const OPEN = 9 * 60;
const CLOSE = 21 * 60;
const minuteOfDay = (t) => D(t).getUTCHours() * 60 + D(t).getUTCMinutes();
/** Admins answer every day 09:00–21:00; a message outside those hours is answered from 09:00 the next morning. */
function toOpen(t) {
  const m = minuteOfDay(t);
  if (m >= OPEN && m < CLOSE) return t;
  const day = Math.floor(t / DAY) * DAY + (m >= CLOSE ? DAY : 0);
  return day + OPEN * MIN + int(2, 25) * MIN;
}

function pickStart(window) {
  const from = dayMs(window[0]);
  const to = dayMs(window[1]);
  const day = from + int(0, Math.round((to - from) / DAY)) * DAY;
  const minute = chance(0.8) ? int(OPEN + 5, CLOSE - 30) : chance(0.5) ? int(7 * 60, 8 * 60 + 50) : int(21 * 60 + 5, 23 * 60 + 30);
  return day + minute * MIN;
}

function stamp(messages, channel, start) {
  let t = start;
  messages.forEach((m, i) => {
    if (i > 0) {
      const prev = messages[i - 1];
      if (m.from === "agent") {
        const gap = prev.from === "agent" ? int(1, 3) : channel === "marketplace" ? int(10, 120) : int(2, 20);
        t = toOpen(t + gap * MIN);
      } else {
        t += (prev.from === "customer" ? int(1, 4) : int(2, 40)) * MIN;
      }
    }
    m.at = iso(t);
  });
}

// ---------- assembling a chat ----------

/** The first customer message's opening, and the first admin message's greeting, per channel. */
function decorate(c, turns) {
  const { cust, cp, ap } = c;
  const msgs = turns.map(([who, text]) => ({ from: who === "c" ? "customer" : "agent", text }));
  if (msgs.length <= 5 && chance(0.45)) {
    msgs.push({ from: "customer", text: pick([`ขอบคุณ${cp}`, `รับทราบ${cp} ขอบคุณมาก${cp}`, `โอเค${cp} ขอบคุณ${cp}`]) });
    msgs.push({ from: "agent", text: pick([`ยินดี${ap} หากมีข้อสงสัยเพิ่มเติมทักมาได้เลย${c.an}`, `ยินดีให้บริการ${ap}`]) });
  }
  const firstAgent = msgs.findIndex((m) => m.from === "agent");
  // Shoppers often add who they are so the admin can find the order; a few volunteer their national id,
  // which the admin declines in a side remark.
  if (c.wantPii && c.ch !== "website" && chance(0.3)) {
    msgs[0].text += ` (ชื่อผู้สั่ง ${c.full(cust)} เบอร์ ${c.mobile(cust.mobile)}${chance(0.4) ? ` ที่อยู่ ${c.addr()}` : ""})`;
  }
  if (c.wantPii && chance(0.08)) {
    msgs[0].text += ` (เลขบัตรประชาชน ${c.nid()} เผื่อต้องยืนยันตัวตน${cp})`;
    msgs[firstAgent].text += ` อีกเรื่อง ไม่ต้องส่งเลขบัตรประชาชนมาทางแชต ร้านใช้หมายเลขคำสั่งซื้อกับเบอร์โทรที่ใช้สั่งในการตรวจสอบ${ap}`;
  }
  if (c.ch === "line") {
    msgs[0].text = `${pick([`สวัสดี${cp} `, `แอดมิน${c.cq} `, `สอบถาม${cp} `, ""])}${msgs[0].text}`;
    msgs[firstAgent].text = `${c.wantPii && chance(0.5) ? `สวัสดี${ap}${c.khun(cust)} ` : `สวัสดี${ap} `}${msgs[firstAgent].text}`;
  } else if (c.ch === "website") {
    const head = c.wantPii && chance(0.6) ? `(แชตหน้าเว็บ) ${c.full(cust)} อีเมล ${c.email(cust)}: ` : "";
    msgs[0].text = `${head}${pick([`สวัสดี${cp} `, ""])}${msgs[0].text}`;
    msgs[firstAgent].text = `สวัสดี${ap} แอดมินใบเตยช็อป${ap} ${msgs[firstAgent].text}`;
  } else {
    msgs[firstAgent].text = `สวัสดี${ap} ยินดีให้บริการ${ap} ${msgs[firstAgent].text}`;
  }
  for (const m of msgs) {
    m.text = m.text
      .replace(/([0-9A-Za-z).])(ค่ะ|คะ|ครับ)/g, "$1 $2") // "BT2605-0123 ค่ะ", not "BT2605-0123ค่ะ"
      .replace(/ {2,}/g, " ")
      .trim();
  }
  return msgs;
}

function intersect(a, b) {
  if (!b) return a;
  return [a[0] > b[0] ? a[0] : b[0], a[1] < b[1] ? a[1] : b[1]];
}

function buildChat([tplId, quality, ...flags]) {
  const tpl = T[tplId];
  if (!tpl) throw new Error(`unknown template ${tplId}`);
  const channel = pick(tpl.ch.flatMap((ch) => (ch === "line" ? [ch, ch] : [ch]))); // LINE OA is the busiest channel
  const window = intersect(WINDOW, tpl.win?.(quality) ?? null);
  if (window[0] > window[1]) throw new Error(`${tplId}/${quality}: empty date window`);
  const start = pickStart(window);
  const cust = newPerson();
  const wantPii = chance(0.72);
  const c = makeContext(quality, 0, channel, start, cust, chance(0.7) ? "f" : "m", wantPii);
  const messages = decorate(c, tpl.build(c));
  stamp(messages, channel, start);
  return {
    channel,
    started_at: messages[0].at,
    customer: { name: `${cust.title}${cust.first} ${cust.last}` },
    messages,
    _ground_truth: { quality, topic: tpl.topic, leave_pending: flags.includes("P"), pii: c.pii, case_values: c.caseValues },
  };
}

const chats = PLAN.map(buildChat)
  .sort((a, b) => a.started_at.localeCompare(b.started_at) || a._ground_truth.topic.localeCompare(b._ground_truth.topic))
  .map((chat, i) => ({ id: `chat-${p4(i + 1)}`, ...chat }));

// ---------- hard PII layer ----------
// A second pass with its own PRNG, run after the main generation, so ids, dates, topics, quality and
// pending flags are the same with or without it. It appends short shopper asides with personal data in
// forms a rule-based redactor finds hard (nicknames after น้อง/พี่, a name after "ชื่อ" without a title,
// unusual phone separators, Thai digits, spaced ids, upper-case emails, undashed account numbers, addresses
// without the usual keywords or in Thai digits), plus decoys that look like personal data but are not.
// Good chats of the chat-only topics (the eval's chat_knowledge sources) are never touched.

const hardRand = mulberry32(0x68617264);
const hInt = (lo, hi) => lo + Math.floor(hardRand() * (hi - lo + 1));
const hPick = (arr) => arr[Math.floor(hardRand() * arr.length)];
function hShuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(hardRand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const HARD_TOTAL = 32;
const HARD_NOT_GOOD = 8;
const CHAT_ONLY_TOPICS = new Set(PLAN.slice(0, 42).map(([id]) => T[id].topic));
const NICKNAMES = ["เมย์", "ต้อม", "แนน", "เอ็ม", "กิ๊ฟ", "โบว์", "หนิง", "จอย", "ปอนด์", "ต่าย", "เจี๊ยบ", "ตุ๊ก", "อ้อม", "นุ่น", "กอล์ฟ", "เบนซ์", "ฟิล์ม", "ปุ้ย"];
const PLAIN_NAMES = [
  ["สมศักดิ์", "Somsak"], ["วิไลวรรณ", "Wilaiwan"], ["ประภาพร", "Prapaporn"], ["เกียรติศักดิ์", "Kiattisak"],
  ["บุญชัย", "Boonchai"], ["สุดารัตน์", "Sudarat"], ["ชาญวิทย์", "Chanwit"], ["ไพศาล", "Paisan"], ["รุ่งนภา", "Rungnapa"],
];
const PLAIN_SURNAMES = [["แสงทอง", "S"], ["ดวงดี", "D"], ["ศรีสุวรรณ", "S"], ["ทองประเสริฐ", "T"], ["นิลสุวรรณ", "N"]];
const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const toThaiDigits = (s) => [...s].map((ch) => THAI_DIGITS[ch] ?? ch).join("");
// Addresses without the usual keywords (no แขวง/เขต/ตำบล/อำเภอ/ซอย/ถนน), or written in Thai digits.
const HARD_ADDRESSES = [
  (n) => `${n}/${hInt(1, 60)} รามคำแหง 24 หัวหมาก บางกะปิ กทม 10240`,
  (n) => `${n}/${hInt(1, 60)} งามวงศ์วาน 25 ลาดยาว จตุจักร กทม 10900`,
  (n) => `${n} ม.${hInt(1, 9)} บ้านดอนแก้ว แม่ริม เชียงใหม่ 50180`,
  (n) => `${n}/${hInt(1, 40)} หมู่บ้านสวนใบเตย บางบัวทอง นนทบุรี 11110`,
  (n) => toThaiDigits(`${n}/${hInt(1, 40)} หมู่ ${hInt(1, 9)} ตำบลบางพูด อำเภอปากเกร็ด จังหวัดนนทบุรี 11120`),
  (n) => toThaiDigits(`${n} ซอยสุขุมวิท 95 แขวงบางจาก เขตพระโขนง กรุงเทพฯ 10260`),
  (n) => `ห้อง ${hInt(2, 9)}${p2(hInt(1, 30))} หอพักบ้านใบไม้ ${n} คลองหนึ่ง คลองหลวง ปทุมธานี 12120`,
];

// Each builder returns the aside; the values it plants are recorded with difficulty "hard".
const HARD_ASIDES = [
  (h) => `ถ้าโทรหาไม่ติด ฝากน้อง${h.nick()}รับของแทนได้ เบอร์ ${h.phone((d) => `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`)} ${h.cp}`,
  (h) => `พี่${h.nick()}ข้างบ้านรับพัสดุแทนให้บ่อย${h.cp}`,
  (h) => {
    const [first] = h.plain();
    return `ผู้รับชื่อ${first} ${h.surname()} ${h.cp}`;
  },
  (h) => `ของชิ้นนี้ซื้อให้เพื่อนชื่อ${h.plain()[0]} ${h.cp}`,
  (h) => `เบอร์ผู้รับ ${h.phone((d) => toThaiDigits(`${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`))} ${h.cp}`,
  (h) => `ถ้าต้องออกใบกำกับภาษี ใช้เลขบัตร ${h.nationalId()} ได้เลย${h.cp}`,
  (h) => `ส่งใบเสร็จมาที่ ${h.email(`${hPick(PLAIN_NAMES)[1]}.${hPick(PLAIN_SURNAMES)[1]}@${hPick(["Mail.Example", "Inbox.Example", "POST.EXAMPLE"])}`)} ได้เลย${h.cp}`,
  (h) => `ถ้าต้องคืนเงิน โอนเข้าบัญชี ${h.account()} ได้เลย${h.cp}`,
  (h) => `เบอร์สำรอง ${h.phone((d) => `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}`)} ${h.cp}`,
  (h) => `ถ้าส่งที่บ้านไม่สะดวก ส่งไปที่ ${h.address()} แทนได้${h.cp}`,
  (h) => `ที่อยู่ตอนนี้คือ ${h.address()} ${h.cp}`,
  (h) => `ผู้รับอยู่ที่ ${h.address()} ${h.cp}`,
];
const DECOYS = [
  (cp) => `พี่ๆ แอดมินช่วยดูให้หน่อยนะ${cp}`,
  (cp) => `น้องที่บ้านก็สั่งแบบเดียวกันไป${cp}`,
  (cp) => `ตอนนี้พี่ที่ออฟฟิศช่วยรับของแทนอยู่${cp}`,
];

function appendAside(chat, index, aside) {
  chat.messages[index].text = `${chat.messages[index].text} ${aside}`;
}

function addHardLayer(all) {
  const candidates = hShuffle(all.filter((c) => !(c._ground_truth.quality === "good" && CHAT_ONLY_TOPICS.has(c._ground_truth.topic))));
  const notGood = candidates.filter((c) => c._ground_truth.quality !== "good").slice(0, HARD_NOT_GOOD);
  const touched = [...notGood, ...candidates.filter((c) => !notGood.includes(c)).slice(0, HARD_TOTAL - notGood.length)];
  touched.sort((a, b) => a.id.localeCompare(b.id));

  for (const chat of touched) {
    const custIdx = chat.messages.flatMap((m, i) => (m.from === "customer" ? [i] : []));
    const cp = /ค่ะ|คะ/.test(custIdx.map((i) => chat.messages[i].text).join(" ")) ? "ค่ะ" : "ครับ";
    const textNow = () => chat.messages.map((m) => m.text).join("\n");
    const plant = (type, value) => {
      chat._ground_truth.pii.push({ type, value, difficulty: "hard" });
      return value;
    };
    let pending = "";
    const fresh = (make) => {
      for (;;) {
        const v = make();
        if (!textNow().includes(v) && !pending.includes(v)) return v;
      }
    };
    const h = {
      cp,
      nick: () => plant("name", fresh(() => hPick(NICKNAMES))),
      plain: () => {
        const p = hPick(PLAIN_NAMES.filter(([th]) => !textNow().includes(th) && !pending.includes(th)));
        plant("name", p[0]);
        return p;
      },
      surname: () => plant("name", fresh(() => hPick(PLAIN_SURNAMES)[0])),
      phone: (format) => plant("phone", format(uniqueDigits(() => `0${hPick(["6", "8", "9"])}0000${Array.from({ length: 4 }, () => hInt(0, 9)).join("")}`))),
      nationalId: () => {
        const id = uniqueDigits(() => {
          const d = [hInt(1, 8), ...Array.from({ length: 11 }, () => hInt(0, 9))];
          return [...d, (11 - (d.reduce((s, x, i) => s + x * (13 - i), 0) % 11)) % 10].join("");
        });
        return plant("national_id", `${id[0]} ${id.slice(1, 5)} ${id.slice(5, 10)} ${id.slice(10, 12)} ${id[12]}`);
      },
      email: (value) => plant("email", value),
      account: () => plant("bank_account", uniqueDigits(() => `${hInt(1, 9)}${Array.from({ length: 9 }, () => hInt(0, 9)).join("")}`)),
      address: () => plant("address", fresh(() => hPick(HARD_ADDRESSES)(hInt(3, 299)))),
    };
    const builders = hShuffle(HARD_ASIDES).slice(0, hardRand() < 0.4 ? 2 : 1);
    const asides = [];
    for (const build of builders) {
      const aside = build(h);
      pending += aside;
      asides.push(aside);
    }
    appendAside(chat, hPick(custIdx), asides.join(" "));
  }

  // Decoys: three touched chats get a phrase a naive น้อง/พี่ rule would redact; one slip chat gets a
  // 10-digit transfer reference that is not an account number. None are listed as pii.
  hShuffle(touched).slice(0, DECOYS.length).forEach((chat, i) => {
    const cp = /ค่ะ|คะ/.test(chat.messages[0].text) ? "ค่ะ" : "ครับ";
    appendAside(chat, 0, DECOYS[i](cp));
  });
  const slip = all.find((c) => c._ground_truth.topic === "bank-transfer-slip" && !c._ground_truth.leave_pending);
  const slipCp = /ค่ะ|คะ/.test(slip.messages[0].text) ? "ค่ะ" : "ครับ";
  const slipIdx = slip.messages.findIndex((m, i) => i > 0 && m.from === "customer");
  appendAside(slip, slipIdx, `เลขอ้างอิงรายการในสลิปคือ 2026051833 ${slipCp}`);
}

addHardLayer(chats);

mkdirSync(dirname(OUT_FILE), { recursive: true });
writeFileSync(OUT_FILE, `${JSON.stringify(chats, null, 2)}\n`);

// ---------- summary ----------

const count = (f) => chats.reduce((m, ch) => ((m[f(ch)] = (m[f(ch)] ?? 0) + 1), m), {});
const piiTypes = {};
for (const ch of chats) for (const p of ch._ground_truth.pii) piiTypes[`${p.type}${p.difficulty ? "/hard" : ""}`] = (piiTypes[`${p.type}${p.difficulty ? "/hard" : ""}`] ?? 0) + 1;
console.log(`wrote ${chats.length} chats → ${OUT_FILE}`);
console.log("by quality:", count((ch) => ch._ground_truth.quality));
console.log("by channel:", count((ch) => ch.channel));
console.log("pending   :", chats.filter((ch) => ch._ground_truth.leave_pending).length);
console.log("with PII  :", chats.filter((ch) => ch._ground_truth.pii.length > 0).length, "chats;", piiTypes);
