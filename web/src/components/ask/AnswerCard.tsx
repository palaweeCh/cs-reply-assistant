import { Link } from "react-router";
import { orderLabel } from "../../lib/brand";
import { formatLatency, formatTime } from "../../lib/format";
import { ANSWER_STATUS_LABEL } from "../../lib/labels";
import { describeRedactions } from "../../lib/redaction";
import { renderRedacted } from "../../lib/transcript";
import type { HistoryEntry } from "../../state/AskHistory";
import { Badge } from "../ui/Badge";
import { Notice } from "../ui/States";
import { AlertIcon, BoltIcon, CheckCircleIcon, ClockIcon, EyeOffIcon } from "../ui/icons";
import { CustomerReply } from "./CustomerReply";
import { FeedbackBox } from "./FeedbackBox";
import { SourceList } from "./SourceList";

const MISSING_CS_NOTE = "ไม่พบข้อมูลเรื่องนี้ ระบบจึงไม่เดาคำตอบ ควรส่งต่อให้ทีมที่ดูแลเรื่องนั้นโดยตรง";

/** The server normalizes spacing, so only a real content change (a redaction) counts as different. */
function sameText(a: string, b: string): boolean {
  const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();
  return norm(a) === norm(b);
}

export function RedactionNotice({ entry }: { entry: HistoryEntry }) {
  const text = describeRedactions(entry.response.redactions);
  if (!text) return null;
  return (
    <Notice tone="accent" icon={<EyeOffIcon className="size-4" />}>
      {text} สิ่งที่ส่งให้โมเดล AI และบันทึกในประวัติคือข้อความที่ลบข้อมูลส่วนตัวแล้วเท่านั้น
    </Notice>
  );
}

export function AnswerCard({ entry, onRated }: { entry: HistoryEntry; onRated: (rating: 1 | -1) => void }) {
  const { response } = entry;
  const answered = response.status === "answered";

  return (
    <article className="card overflow-hidden" aria-labelledby={`answer-${response.id}`}>
      <header className="border-b border-line px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          {answered ? (
            <Badge tone="good" icon={<CheckCircleIcon className="size-3.5" />}>
              {ANSWER_STATUS_LABEL.answered}
            </Badge>
          ) : (
            <Badge tone="warn" icon={<AlertIcon className="size-3.5" />}>
              {ANSWER_STATUS_LABEL.not_found}
            </Badge>
          )}
          <span className="text-xs text-ink-3">
            <span className={entry.orderId ? "font-mono" : undefined}>{orderLabel(entry.orderId)}</span> · ส่งเข้ามาเมื่อ{" "}
            {formatTime(entry.askedAt)} น.
          </span>
        </div>
        <h2 id={`answer-${response.id}`} className="mt-2 text-[17px] font-semibold text-ink">
          {entry.typedQuestion}
        </h2>
        {sameText(entry.typedQuestion, response.question) ? null : (
          <p className="mt-1 text-sm text-ink-2">
            <span className="text-ink-3">ข้อความที่ระบบใช้ค้นหา (ลบข้อมูลส่วนตัวแล้ว): </span>
            {renderRedacted(response.question)}
          </p>
        )}
      </header>

      <div className="space-y-4 px-5 py-4">
        <RedactionNotice entry={entry} />

        <CustomerReply reply={response.answer} />

        {answered ? null : (
          <Notice tone="warn" icon={<AlertIcon />} title="สำหรับ CS เท่านั้น ไม่ต้องส่งให้ลูกค้า">
            {/* Responses kept from before cs_note existed have no note: fall back to a generic one. */}
            <p className="whitespace-pre-line">{response.cs_note ?? MISSING_CS_NOTE}</p>
          </Notice>
        )}

        {response.sources.length > 0 ? <SourceList sources={response.sources} /> : null}

        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
          {response.cached ? (
            <Badge tone="accent" icon={<BoltIcon className="size-3" />}>
              ตอบจากแคช ไม่นับโควตาคำถามใหม่
            </Badge>
          ) : null}
          <span>
            โมเดล <span className="font-mono">{response.model}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <ClockIcon className="size-3.5" />
            {formatLatency(response.latency_ms)}
          </span>
          <span>
            เหลือ {response.quota.remaining_today}/{response.quota.limit_today} คำถามวันนี้
          </span>
          <Link to="/about#flow" className="text-accent-ink underline-offset-2 hover:underline">
            ทำไมถึงตอบแบบนี้
          </Link>
        </p>

        <FeedbackBox queryId={response.id} rating={entry.rating} onRated={onRated} />
      </div>
    </article>
  );
}
