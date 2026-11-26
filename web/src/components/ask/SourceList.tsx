import type { AnswerSource, SourceType } from "@cs/shared";
import { useId, useState } from "react";
import { cx } from "../../lib/cx";
import { SOURCE_TYPE_LABEL } from "../../lib/labels";
import { splitByQuote } from "../../lib/quote";
import { Badge, type Tone } from "../ui/Badge";
import { AlertIcon, CheckCircleIcon, ChevronDownIcon, InfoIcon } from "../ui/icons";

const TYPE_TONE: Record<SourceType, Tone> = {
  manual: "accent",
  faq: "neutral",
  product: "neutral",
  order: "neutral",
  chat: "neutral",
};

export function VerifiedMark({ source }: { source: AnswerSource }) {
  if (source.quote === null) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-ink-3">
        <InfoIcon className="size-3.5" />
        อ้างอิงโดยไม่มีข้อความยกมา
      </span>
    );
  }
  if (source.verified) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-good-ink">
        <CheckCircleIcon className="size-3.5" />
        ตรวจแล้วว่าข้อความนี้อยู่ในเอกสาร
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-warn-ink">
      <AlertIcon className="size-3.5" />
      ยังยืนยันไม่ได้ว่าข้อความที่อ้างอยู่ในเอกสาร
    </span>
  );
}

function SourceItem({ source, index }: { source: AnswerSource; index: number }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const parts = splitByQuote(source.snippet, source.verified ? source.quote : null);

  return (
    <li className={cx("rounded-xl border bg-surface", source.quote !== null && !source.verified ? "border-warn/60" : "border-line")}>
      <div className="flex flex-col gap-2 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-subtle text-[11px] font-semibold text-ink-2 tabular-nums">
            {index + 1}
          </span>
          <Badge tone={TYPE_TONE[source.source_type]}>{SOURCE_TYPE_LABEL[source.source_type]}</Badge>
          <span className="min-w-0 font-medium text-ink">{source.title}</span>
        </div>
        {source.quote ? (
          <blockquote className="border-l-2 border-line-strong pl-3 text-sm text-ink-2">“{source.quote}”</blockquote>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <VerifiedMark source={source} />
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md text-sm font-medium text-accent-ink hover:underline"
          >
            {open ? "ซ่อนข้อความต้นฉบับ" : "ดูข้อความต้นฉบับ"}
            <ChevronDownIcon className={cx("size-4 transition-transform", open && "rotate-180")} />
          </button>
        </div>
      </div>
      <div id={panelId} hidden={!open} className="border-t border-line bg-subtle/60 px-4 py-3">
        <p className="text-sm whitespace-pre-line text-ink-2">
          {parts.map((part, i) => (part.highlight ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>))}
        </p>
        {source.quote !== null && !source.verified ? (
          <p className="mt-2 text-xs text-warn-ink">ไม่พบข้อความที่อ้างในเอกสารนี้ ควรอ่านต้นฉบับก่อนตอบลูกค้า</p>
        ) : null}
        <p className="mt-2 font-mono text-xs break-all text-ink-3">{source.source_ref}</p>
      </div>
    </li>
  );
}

export function SourceList({ sources }: { sources: AnswerSource[] }) {
  const verified = sources.filter((s) => s.verified).length;
  return (
    <section aria-label="หลักฐานที่ใช้ตอบ">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">หลักฐานที่ใช้ตอบ (ให้ CS ตรวจก่อนส่ง)</h3>
        <p className="text-xs text-ink-3">
          ตรวจข้อความที่อ้างแล้ว {verified} จาก {sources.length} แหล่ง
        </p>
      </div>
      <ol className="space-y-2">
        {sources.map((s, i) => (
          <SourceItem key={s.source_ref} source={s} index={i} />
        ))}
      </ol>
    </section>
  );
}
