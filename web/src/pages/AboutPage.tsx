import { useEffect, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { PageHeader } from "../components/ui/PageHeader";
import { SHOP_NAME } from "../lib/brand";
import {
  BoltIcon,
  ChartIcon,
  ChatIcon,
  CheckCircleIcon,
  ClockIcon,
  DocumentIcon,
  EyeOffIcon,
  GaugeIcon,
  ListIcon,
  LockIcon,
  RefreshIcon,
  ReviewIcon,
  SearchIcon,
  XCircleIcon,
} from "../components/ui/icons";

// Every statement on this page mirrors docs/ARCHITECTURE.md and docs/PII_RESULTS.md. Keep them in sync,
// and do not add numbers those docs do not state.

interface Step {
  title: string;
  body: ReactNode;
  tech: string;
  icon: ReactNode;
  branch?: { tone: "accent" | "warn"; text: string };
}

const FLOW: Step[] = [
  {
    title: "จำกัดความถี่ต่อนาที",
    body: "ทุก API รับได้ 60 ครั้งต่อนาทีต่อผู้ใช้ และการขอร่างคำตอบรับได้ 10 ครั้งต่อนาทีต่อผู้ใช้ นับในหน่วยความจำของเซิร์ฟเวอร์",
    tech: "burst limit",
    icon: <ClockIcon className="size-4" />,
    branch: { tone: "warn", text: "ถี่เกินไป → ตอบ 429 พร้อม Retry-After" },
  },
  {
    title: "ทำความสะอาดข้อความ",
    body: "ลบอักขระที่มองไม่เห็น (เช่น zero-width space, soft hyphen, BOM) แปลงตัวอักษรเต็มความกว้างและตัวเลขทุกระบบ (ไทย เต็มความกว้าง ฯลฯ) เป็น ASCII แล้วทำ NFC ก่อนขั้นตอนอื่น เพื่อไม่ให้ใช้อักขระพวกนี้ซ่อนตัวเลขจากตัวลบข้อมูลได้",
    tech: "cleanInput",
    icon: <RefreshIcon className="size-4" />,
  },
  {
    title: "ลบข้อมูลส่วนตัวออกจากคำถาม",
    body: "ตัวลบแบบใช้กฎหาชื่อคนไทยที่มีคำนำหน้า เบอร์โทร ที่อยู่ เลขบัตรประชาชน (ตรวจเลขตรวจสอบ) อีเมล และเลขบัญชี แล้วแทนด้วยป้าย เช่น [เบอร์โทร] ก่อนเก็บ บันทึก ค้นหา หรือส่งให้ Claude",
    tech: "pii.redact",
    icon: <EyeOffIcon className="size-4" />,
  },
  {
    title: "ดูแคชคำตอบ",
    body: "คีย์ของแคชคือ เวอร์ชันรูปแบบคำตอบ + คำสั่งซื้อ + ข้อความที่ลบข้อมูลส่วนตัวแล้วและจัดรูปแบบแล้ว + เวอร์ชันของดัชนีค้นหา คำตอบที่เก็บไว้ในรูปแบบเก่าจึงไม่ถูกนำมาใช้ คำตอบจากแคชมีโควตาของตัวเอง และถ้าผู้ใช้คนเดิมถามซ้ำในวันเดียวกัน ระบบคืนรหัส log เดิมแทนการเพิ่มแถวใหม่ สถิติจึงไม่ถูกปั่น",
    tech: "answer_cache",
    icon: <BoltIcon className="size-4" />,
    branch: { tone: "accent", text: "เจอในแคช → ตอบทันที ไม่ใช้โควตาคำถามใหม่และไม่เสียค่า AI (cached: true)" },
  },
  {
    title: "ตรวจโควตาและจองงบ",
    body: "ตรวจตามลำดับแบบ atomic: คำถามใหม่ต่อผู้ใช้ต่อวัน → คำถามใหม่ของทั้งเว็บต่อวัน → งบรายเดือนและงบรายวัน แล้วจองงบ (budget hold) ด้วยค่าใช้จ่ายกรณีแย่ที่สุด (8,000 โทเคนขาเข้า + 2,000 โทเคนขาออก) ภายใต้ advisory lock คำขอที่มาพร้อมกันจึงใช้งบเกินไม่ได้ นับวันตามเวลาไทย",
    tech: "usage · budget_holds",
    icon: <GaugeIcon className="size-4" />,
    branch: { tone: "warn", text: "เกินโควตาหรืองบ → ตอบ 429 พร้อม Retry-After" },
  },
  {
    title: "ค้นหาแบบไฮบริด เฉพาะข้อมูลที่อนุญาต",
    body: "ค้นด้วยคีย์เวิร์ด (ตัดคำไทยด้วย Intl.Segmenter แล้วค้นด้วย tsvector) และด้วยเวกเตอร์ (pgvector) อย่างละ 20 อันดับ รวมอันดับด้วย Reciprocal Rank Fusion (k = 60) เก็บ 8 chunk แรก ค้นเฉพาะข้อมูลกลาง (นโยบายร้าน สินค้า FAQ และแชทที่อนุมัติแล้ว) และไม่ค้นข้อมูลคำสั่งซื้อเลย",
    tech: "search.hybrid + search/scope.ts",
    icon: <SearchIcon className="size-4" />,
  },
  {
    title: "Claude ร่างข้อความตอบลูกค้าพร้อมอ้างอิง",
    body: "บริบท = ข้อมูลทุกหัวข้อของคำสั่งซื้อที่เลือก (ใส่ทั้งหมดเสมอ) + chunk ที่ค้นเจอ แต่ละชิ้นมีรหัสเช่น [S3] โมเดลต้องตอบจากแหล่งเหล่านี้เท่านั้น ผลลัพธ์เป็นโครงสร้าง { status, answer, citations: [{ source_id, quote }] } โดย answer คือข้อความที่ส่งให้ลูกค้าได้ทันที",
    tech: "Claude Sonnet 5.5 · structured output · effort low",
    icon: <ChatIcon className="size-4" />,
    branch: { tone: "warn", text: "ไม่มีข้อมูล → not_found: ข้อความขอเวลาตรวจสอบสำหรับลูกค้า + บันทึกสำหรับ CS ว่าควรถามทีมไหน" },
  },
  {
    title: "ตรวจข้อความที่อ้างฝั่งเซิร์ฟเวอร์",
    body: "ทุก quote ต้องเป็นข้อความที่อยู่ในแหล่งที่อ้างจริง (ไม่สนช่องว่าง) ถ้าไม่เจอจะติดป้ายว่ายังยืนยันไม่ได้ และถ้าคำตอบไม่มีอ้างอิงที่ตรวจผ่านเลย ระบบเปลี่ยนเป็น not_found",
    tech: "citations.verify",
    icon: <CheckCircleIcon className="size-4" />,
  },
  {
    title: "บันทึกค่าใช้จ่ายจริง ปล่อยงบที่จอง และเก็บแคช",
    body: "บันทึกเฉพาะคำถามที่ลบข้อมูลส่วนตัวแล้ว พร้อมผลลัพธ์ แหล่งที่มา โมเดล จำนวนโทเคน ค่าใช้จ่ายจริง และเวลาตอบ การจองงบจบเมื่อบันทึกค่าใช้จ่ายจริงแล้ว (หรือหมดอายุใน 10 นาที) จากนั้นเก็บคำตอบลงแคช",
    tech: "query_logs",
    icon: <ListIcon className="size-4" />,
  },
];

const LIMITS: [string, string][] = [
  ["20", "คำถามใหม่ต่อผู้ใช้ต่อวัน"],
  ["100", "คำตอบจากแคชต่อผู้ใช้ต่อวัน"],
  ["100", "คำถามใหม่ของทั้งเว็บต่อวัน"],
  ["$10", "งบค่า AI ต่อเดือน แบ่งเป็นงบรายวัน"],
  ["60 / 10", "ครั้งต่อนาทีต่อผู้ใช้ (ทุก API / ขอร่างคำตอบ)"],
];

const STACK: [string, string][] = [
  ["Runtime", "Node.js 22, TypeScript (ESM, strict)"],
  ["HTTP", "Express 5, zod สำหรับตรวจข้อมูล, pino สำหรับ log"],
  ["ฐานข้อมูล", "PostgreSQL 17 + pgvector เขียน SQL เอง migration เป็นไฟล์ .sql เรียงเลข"],
  ["Embedding", "โมเดล ONNX รันในเครื่องผ่าน @huggingface/transformers (ไม่มีค่าใช้จ่ายต่อครั้ง): multilingual-e5-small และ bge-m3 ผลทดสอบเป็นตัวเลือกค่าเริ่มต้น"],
  ["ค้นคำไทย", "Intl.Segmenter('th') ตัดคำ เก็บเป็นโทเคน แล้วทำ to_tsvector('simple', …) + GIN index"],
  ["โมเดลตอบ", "Claude Sonnet 5.5 ผ่าน @anthropic-ai/sdk แบบ structured output"],
  ["โมเดลเบา", "Claude Haiku 5.5 สรุปแชทเก่าเป็น Q&A"],
  ["สำรองเมื่อไม่มี API key", "extractive: เลือกประโยคจากแหล่งอันดับต้น ใช้ในเทสต์ด้วย"],
  ["เว็บ", "React 19 + Vite + TypeScript, TanStack Query, React Router, Tailwind CSS v4"],
  ["เทสต์", "vitest + supertest กับ Postgres จริง และ Playwright smoke test สำหรับเว็บ"],
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20">
      <h2 id={`${id}-title`} className="mb-3 text-xl font-semibold text-ink">
        {title}
      </h2>
      <div className="prose-thai space-y-3 text-[15px] text-ink-2">{children}</div>
    </section>
  );
}

function Code({ children }: { children: ReactNode }) {
  return <code className="font-mono text-sm">{children}</code>;
}

function FlowDiagram() {
  return (
    <figure className="card m-0 p-5" aria-labelledby="flow-caption">
      <figcaption id="flow-caption" className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold text-ink">เส้นทางของหนึ่งข้อความจากลูกค้า: POST /api/ask</span>
        <span className="text-xs text-ink-3">ทุกขั้นทำที่เซิร์ฟเวอร์</span>
      </figcaption>
      <ol className="relative">
        {FLOW.map((step, i) => (
          <li key={step.title} className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3 pb-5 last:pb-0">
            {i < FLOW.length - 1 ? <span aria-hidden="true" className="absolute top-9 bottom-0 left-[1.0625rem] w-px bg-line-strong" /> : null}
            <span className="relative z-[1] grid size-9 place-items-center rounded-full border border-line bg-accent-soft text-accent-ink">
              {step.icon}
            </span>
            <div className="min-w-0 pt-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-xs font-semibold text-ink-3 tabular-nums">{i + 1}</span>
                <span className="font-medium text-ink">{step.title}</span>
                <code className="rounded-md bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-3">{step.tech}</code>
              </p>
              <p className="mt-1 text-sm text-ink-2">{step.body}</p>
              {step.branch ? (
                <p
                  className={
                    step.branch.tone === "accent"
                      ? "mt-2 inline-flex rounded-lg bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-ink"
                      : "mt-2 inline-flex rounded-lg bg-warn-soft px-2.5 py-1 text-xs font-medium text-warn-ink"
                  }
                >
                  ↳ {step.branch.text}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function ScopeDiagram() {
  const box = "rounded-xl border p-3 text-sm";
  return (
    <figure className="card m-0 p-5" aria-labelledby="scope-caption">
      <figcaption id="scope-caption" className="mb-3 font-semibold text-ink">
        เมื่อ CS เลือก “คำสั่งซื้อ A” ระบบใช้ข้อมูลได้แค่สองกล่องซ้าย
      </figcaption>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${box} border-good/50 bg-good-soft`}>
          <p className="flex items-center gap-1.5 font-medium text-ink">
            <DocumentIcon className="size-4 text-good-ink" />
            ข้อมูลกลาง
          </p>
          <p className="mt-1 text-xs text-ink-2">นโยบายร้าน ข้อมูลสินค้า FAQ และ Q&A จากแชทที่อนุมัติแล้ว</p>
          <p className="mt-2 flex items-center gap-1 text-xs font-medium text-good-ink">
            <CheckCircleIcon className="size-3.5" />
            ค้นได้
          </p>
        </div>
        <div className={`${box} border-accent-ink/40 bg-accent-soft`}>
          <p className="flex items-center gap-1.5 font-medium text-ink">
            <ListIcon className="size-4 text-accent-ink" />
            คำสั่งซื้อ A (ที่เลือก)
          </p>
          <p className="mt-1 text-xs text-ink-2">สถานะ รายการสินค้า การชำระเงิน การจัดส่ง และไทม์ไลน์</p>
          <p className="mt-2 flex items-center gap-1 text-xs font-medium text-accent-ink">
            <CheckCircleIcon className="size-3.5" />
            ไม่ถูกค้น แต่ใส่ทั้งหมดในบริบททุกครั้ง
          </p>
        </div>
        <div className={`${box} border-dashed border-line-strong bg-subtle`}>
          <p className="flex items-center gap-1.5 font-medium text-ink-2">
            <LockIcon className="size-4 text-ink-3" />
            คำสั่งซื้ออื่นทั้งหมด
          </p>
          <p className="mt-1 text-xs text-ink-3">ข้อมูลของลูกค้ารายอื่น</p>
          <p className="mt-2 flex items-center gap-1 text-xs font-medium text-bad-ink">
            <XCircleIcon className="size-3.5" />
            ใช้ไม่ได้ทุกเส้นทาง
          </p>
        </div>
      </div>
    </figure>
  );
}

function ChatPipeline() {
  const steps = [
    "แชทเก่ากับลูกค้า (LINE เว็บไซต์ มาร์เก็ตเพลส)",
    "ลบข้อมูลส่วนตัวในหน่วยความจำ",
    "สรุปเป็น Q&A (Claude Haiku 5.5)",
    "รอตรวจในคิว",
    "คนอนุมัติ",
    "เข้าดัชนีเป็นเอกสารประเภทแชท",
  ];
  return (
    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2" aria-label="ขั้นตอนจากแชทเก่าเป็นความรู้">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className={i === 4 ? "rounded-lg bg-accent px-2.5 py-1 text-sm font-medium text-on-accent" : "rounded-lg border border-line bg-surface px-2.5 py-1 text-sm text-ink"}>
            {s}
          </span>
          {i < steps.length - 1 ? (
            <span aria-hidden="true" className="text-ink-3">
              →
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function AboutPage() {
  const { hash } = useLocation();
  // Deep links such as /about#flow (from the answer card) land on their section.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <div className="max-w-4xl">
      <PageHeader
        eyebrow="สำหรับผู้ที่สนใจด้านเทคนิค"
        title="ระบบนี้ทำงานอย่างไร"
        description={`ระบบช่วยทีมดูแลลูกค้า (CS) ของ “${SHOP_NAME}” ร้านค้าออนไลน์สมมติ ร่างข้อความตอบลูกค้าจากข้อมูลที่ตรวจได้ ข้อมูลทั้งหมดในเดโมนี้เป็นข้อมูลสมมติ`}
      />

      <div className="space-y-10">
        <Section id="problem" title="ปัญหาที่แก้">
          <p>
            ลูกค้าทักเข้ามาทาง LINE แชทบนเว็บไซต์ หรือมาร์เก็ตเพลส เพื่อถามเรื่องสินค้า การชำระเงิน การจัดส่ง หรือการคืนสินค้า
            แอดมินอาจไม่รู้คำตอบทุกเรื่อง และหลายคำถามขึ้นกับคำสั่งซื้อของลูกค้ารายนั้น เช่น ของถึงเมื่อไหร่ หรือคืนเงินแล้วหรือยัง
          </p>
          <p>
            ระบบนี้ให้ CS เลือกคำสั่งซื้อของลูกค้า (หรือไม่เลือกถ้าเป็นคำถามทั่วไป) วางข้อความของลูกค้า แล้วได้ข้อความตอบที่สุภาพ คัดลอกไปส่งได้ทันที
            พร้อมหลักฐานที่ตรวจได้ให้ CS ดูก่อนส่ง ถ้าไม่มีข้อมูลเรื่องนั้น ระบบจะให้ข้อความขอเวลาตรวจสอบไว้ส่งลูกค้า และบันทึกสำหรับ CS ว่าควรถามทีมไหน แทนการเดา
          </p>
        </Section>

        <Section id="reply" title="ข้อความที่ส่งให้ลูกค้าได้ทันที">
          <p>
            ข้อความตอบเป็นภาษาพูดที่สุภาพ พูดกับลูกค้าโดยตรง ไม่มีคำทักทายหรือคำลงชื่อ ไม่ใช้คำแทนตัว (ใช้ “ทางร้าน” หรือ “ทางเรา”) ยาว 1–5 ประโยค
            ถ้ามีขั้นตอนจะเขียนเป็นข้อพร้อมเมนูที่ต้องกด และไม่พูดถึงแหล่งข้อมูลหรือช่องทางภายใน
          </p>
          <p>
            เซิร์ฟเวอร์เขียนคำลงท้ายเป็น ค่ะ/คะ เสมอ หน้าเว็บมีปุ่มสลับเป็น ครับ ซึ่งเปลี่ยนทั้งข้อความที่แสดงและข้อความที่คัดลอก
            ส่วนบันทึกสำหรับ CS แสดงแยกไว้ชัดเจนว่าไม่ต้องส่งให้ลูกค้า
          </p>
        </Section>

        <Section id="flow" title="เส้นทางของหนึ่งข้อความจากลูกค้า">
          <FlowDiagram />
          <p>
            ถ้าไม่ได้ตั้ง <Code>ANTHROPIC_API_KEY</Code> ระบบใช้ตัวตอบแบบ extractive ที่เลือกประโยคจากแหล่งอันดับต้นแทน
            จึงรันได้ครบโดยไม่ต้องมี key และเทสต์ไม่ต้องเรียก API จริง
          </p>
        </Section>

        <Section id="scoping" title="แยกข้อมูลของแต่ละคำสั่งซื้อ">
          <ScopeDiagram />
          <p>
            ข้อมูลคำสั่งซื้อไม่ถูกค้นเลย เมื่อเลือกคำสั่งซื้อ ระบบใส่ทุกหัวข้อของคำสั่งซื้อนั้นในบริบทเสมอ เพราะข้อมูลมีขนาดเล็กและเกี่ยวข้องทุกครั้ง
            เหมือนการเปิดดูคำสั่งซื้อในระบบหลังร้านจริง ส่วนการค้นหาใช้เฉพาะข้อมูลกลาง คำถามทั่วไป (ไม่เลือกคำสั่งซื้อ) จึงไม่เห็นข้อมูลคำสั่งซื้อใดเลย
          </p>
          <p>
            ข้อมูลของคำสั่งซื้ออื่นต้องไม่ไปถึงคำตอบ เทสต์แบบ integration ฝังข้อเท็จจริงเฉพาะไว้ในคำสั่งซื้อ B แล้วยืนยันว่าคำตอบของคำสั่งซื้อ A ไม่มีข้อมูลนั้น
            และในชุดทดสอบ ถ้าคำตอบมีเลขคำสั่งซื้ออื่นที่ไม่ใช่คำสั่งซื้อที่เลือก จะนับเป็นข้อมูลรั่ว
          </p>
        </Section>

        <Section id="chats" title="จากแชทเก่า สู่ความรู้ที่คนอนุมัติแล้ว">
          <div className="card p-5">
            <ChatPipeline />
          </div>
          <p>
            แชทเก่ามีความรู้ที่เอกสารไม่มี แต่ก็มีข้อมูลส่วนตัว ข้อมูลที่ล้าสมัย และคำตอบที่ผิด ระบบจึงลบข้อมูลส่วนตัวในหน่วยความจำก่อนบันทึก ข้อความดิบที่มีข้อมูลส่วนตัวไม่ถูกเขียนลงฐานข้อมูลเลย
            จากนั้นสรุปเป็นคู่คำถาม–คำตอบแบบทั่วไป ไม่มีเลขคำสั่งซื้อ เลขพัสดุ หรือรายละเอียดเฉพาะราย และรอให้คนตรวจ
            เมื่ออนุมัติ ระบบนำ Q&A เข้าดัชนีเป็นเอกสารประเภทแชทภายใน transaction เดียว และใช้เป็นข้อมูลกลางสำหรับลูกค้าทุกคน
          </p>
          <p>
            ดูตัวอย่างได้ที่{" "}
            <Link to="/admin/review" className="font-medium text-accent-ink hover:underline">
              คิวตรวจแชท
            </Link>
          </p>
        </Section>

        <Section id="pii" title="การลบข้อมูลส่วนตัว วัดผลอย่างไร">
          <p>
            ตัวลบข้อมูลส่วนตัวใช้กฎล้วน ไม่มีโมเดล ผลจึงคงที่และเขียนเทสต์ได้ วัดผลกับชุดทดสอบที่รู้ค่าจริง (ground truth) ซึ่งเขียนโดย agent อีกตัวที่ไม่เคยเห็นกฎ
            แต่ละชุดวัดแบบ blind ครั้งเดียวก่อนจะเปิดดู
          </p>
          <p>
            รูปแบบที่คนเขียนกันปกติ (ชื่อที่มีคำนำหน้า เบอร์โทรมีขีด เลขบัตร 13 หลัก อีเมลและเลขบัญชีทั่วไป) ลบได้เกือบครบ: 85/85, 87/87 และ 87/88 ในชุด blind ทั้งสามชุด
            ชุด blind สุดท้ายลบได้รวม 155 จาก 185 รายการ (83.8%) โดยรูปแบบยากลบได้ 68 จาก 97
          </p>
          <p>
            สิ่งที่เรียนรู้คือ การไล่เพิ่มกฎตามรูปแบบที่เจอใช้ไม่ได้กับรูปแบบใหม่ แต่กฎเชิงโครงสร้างใช้ได้ เมื่อเปลี่ยนกฎตัวเลขเป็นกฎเดียวที่ดูจำนวนหลัก เลขตรวจสอบ และคำใกล้เคียง
            ตัวเลขรูปแบบยากเกือบลบได้หมด ส่วนโจทย์เปิดคือชื่อลอย ๆ ที่ไม่มีคำนำหน้าหรือคำบอกใบ้ ซึ่งลบได้ราวครึ่งเดียว (22 จาก 45 ในชุดสุดท้าย) เพราะหน้าตาเหมือนคำทั่วไป
          </p>
          <p>
            เพราะลบได้ไม่ครบทุกกรณี ระบบจึงไม่แสดงคำถามของผู้เยี่ยมชมคนอื่นต่อสาธารณะ และทำความสะอาดอักขระก่อนลบข้อมูล
            ขั้นต่อไป (ยังไม่ได้ทำ) คือเพิ่มตัวตรวจชื่อชั้นที่สอง เช่น โมเดล NER ภาษาไทย หรือให้ Claude Haiku ช่วยมาร์กตำแหน่งชื่อ โดยเก็บกฎไว้เป็นชั้นแรก
            ดูรายงานที่วัดกับแชทตัวอย่างได้ที่{" "}
            <Link to="/admin/eval" className="font-medium text-accent-ink hover:underline">
              ผลทดสอบความแม่นยำ
            </Link>
          </p>
        </Section>

        <Section id="eval" title="วัดผลด้วยตัวเลข ไม่ใช่ความรู้สึก">
          <p>
            ชุดทดสอบเป็นข้อความแบบที่ลูกค้าส่งเข้ามาจริง มีคำตอบที่คาดไว้ล่วงหน้า แบ่งเป็นหมวด: สินค้า นโยบายร้าน FAQ เฉพาะคำสั่งซื้อ กับดักข้ามคำสั่งซื้อ ความรู้จากแชท เรื่องที่ไม่มีในข้อมูล และข้อความที่มีข้อมูลส่วนตัว (รวมที่อยู่)
          </p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {[
              ["Recall@5, Recall@10, MRR", "ค้นเจอแหล่งที่ถูกต้องในอันดับต้นหรือไม่"],
              ["ความถูกต้องของคำตอบ", "คำตอบมีคำที่ต้องมีครบทุกกลุ่ม"],
              ["ตอบ “ไม่พบข้อมูล” ถูก", "คำถามที่ไม่มีในข้อมูล ระบบไม่เดา"],
              ["ข้อมูลผิดหลุด (leakage)", "คำตอบไม่มีข้อความต้องห้าม และไม่มีเลขคำสั่งซื้ออื่น"],
              ["อ้างอิงตรวจผ่าน", "ทุกแหล่งที่อ้างผ่านการตรวจ quote"],
              ["พร้อมส่งลูกค้า", "มีคำลงท้ายสุภาพ ไม่มีรหัสแหล่งข้อมูลหรือข้อมูลภายใน และยาวไม่เกิน 700 ตัวอักษร"],
              ["รายงานการลบข้อมูลส่วนตัว", "วัดกับข้อมูลที่ฝังไว้โดยรู้ค่าจริงในแชทตัวอย่าง"],
            ].map(([k, v]) => (
              <li key={k} className="rounded-xl border border-line bg-surface px-3 py-2">
                <p className="text-sm font-medium text-ink">{k}</p>
                <p className="text-xs text-ink-3">{v}</p>
              </li>
            ))}
          </ul>
          <p>
            ผลแต่ละรอบเก็บไว้เพื่อเทียบวิธีค้นหา (hybrid / vector / keyword) และโมเดล embedding โมเดล embedding ค่าเริ่มต้นเลือกจากผลนี้ ดูได้ที่{" "}
            <Link to="/admin/eval" className="font-medium text-accent-ink hover:underline">
              ผลทดสอบความแม่นยำ
            </Link>
          </p>
        </Section>

        <Section id="cost" title="คุมค่าใช้จ่ายของเดโมสาธารณะ">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {LIMITS.map(([v, k]) => (
              <div key={k} className="card px-4 py-3">
                <p className="text-xl font-semibold text-ink">{v}</p>
                <p className="text-sm text-ink-3">{k}</p>
              </div>
            ))}
          </div>
          <p>
            งบรายวันคืองบรายเดือนหารด้วยจำนวนวันของเดือน การตรวจงบทั้งรายเดือนและรายวันนับค่าใช้จ่ายที่บันทึกแล้วรวมกับงบที่จองไว้ คำขอที่มาพร้อมกันจึงใช้งบเกินไม่ได้
            เกินงบรายเดือนแล้วระบบตอบได้เฉพาะคำตอบในแคช
          </p>
          <p>
            ถ้าเรียกโมเดลแล้วเสียเงินแต่ใช้ผลไม่ได้ ระบบยังบันทึกค่าใช้จ่ายและนับคำถามนั้น จะคืนโควตาให้เฉพาะกรณีที่ไม่ได้เรียกโมเดลเลย embedding รันในเครื่องจึงไม่มีค่าใช้จ่ายต่อครั้ง
            และคำถามแนะนำถูกตอบล่วงหน้าไว้ในแคชได้ด้วยคำสั่ง <Code>npm run warm-cache</Code>
          </p>
          <p>
            ผู้ใช้ถูกระบุด้วย sha256 ของ IP ผสมค่า salt เท่านั้น ไม่เก็บ IP จริง ที่อยู่ IPv6 ถูกย่อเหลือ /64 เพราะบ้านหนึ่งหลังได้ทั้ง /64
            และที่อยู่ IPv4 ที่อยู่ในรูป IPv6 นับเป็น IPv4
          </p>
        </Section>

        <Section id="admin" title="หน้าหลังบ้านเปิดให้ดู">
          <p>
            ทุกหน้าหลังบ้านเปิดให้ผู้เยี่ยมชมดูแบบอ่านอย่างเดียว เพื่อให้เห็นว่าระบบทำงานอย่างไร การอนุมัติหรือปฏิเสธต้องใช้ admin token ของเจ้าของระบบ ซึ่งส่งเป็น{" "}
            <Code>Authorization: Bearer</Code>
          </p>
          <p>
            ยกเว้นข้อความคำถามในประวัติคำถาม: คำถามของผู้เยี่ยมชมคนอื่นไม่แสดงต่อสาธารณะ แม้จะลบข้อมูลส่วนตัวแล้ว เห็นได้เฉพาะผู้ที่ใส่ admin token
          </p>
          <div className="flex flex-wrap gap-2">
            {[
              ["/admin", "ภาพรวมระบบ", <GaugeIcon key="g" />],
              ["/admin/documents", "เอกสาร", <DocumentIcon key="d" />],
              ["/admin/review", "คิวตรวจแชท", <ReviewIcon key="r" />],
              ["/admin/eval", "ผลทดสอบความแม่นยำ", <ChartIcon key="c" />],
              ["/admin/queries", "ประวัติคำถาม", <ListIcon key="l" />],
            ].map(([to, label, icon]) => (
              <Link
                key={to as string}
                to={to as string}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink-2 hover:border-accent-ink hover:text-accent-ink"
              >
                {icon}
                {label}
              </Link>
            ))}
          </div>
        </Section>

        <Section id="stack" title="เทคโนโลยีที่ใช้">
          <div className="card overflow-hidden">
            <dl className="divide-y divide-line">
              {STACK.map(([k, v]) => (
                <div key={k} className="grid gap-1 px-4 py-2.5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-sm font-medium text-ink">{k}</dt>
                  <dd className="text-sm text-ink-2">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Section>
      </div>
    </div>
  );
}
