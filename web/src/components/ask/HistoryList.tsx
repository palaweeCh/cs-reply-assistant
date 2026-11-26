import { orderLabel } from "../../lib/brand";
import { cx } from "../../lib/cx";
import { formatTime } from "../../lib/format";
import { ANSWER_STATUS_LABEL } from "../../lib/labels";
import { renderRedacted } from "../../lib/transcript";
import type { HistoryEntry } from "../../state/AskHistory";
import { HistoryIcon } from "../ui/icons";

export function HistoryList({ entries, selectedId, onSelect }: { entries: HistoryEntry[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <section aria-labelledby="history-title" className="card p-4">
      <h2 id="history-title" className="flex items-center gap-2 text-sm font-semibold text-ink">
        <HistoryIcon className="size-4 text-ink-3" />
        เรื่องที่ตอบไปในแท็บนี้
      </h2>
      <p className="mt-0.5 text-xs text-ink-3">กดเพื่อเปิดคำตอบเดิมอีกครั้ง (ไม่ส่งซ้ำ ไม่ใช้โควตา)</p>
      {entries.length === 0 ? (
        <p className="mt-4 rounded-lg bg-subtle px-3 py-4 text-center text-sm text-ink-3">ยังไม่มีเรื่องที่ตอบ</p>
      ) : (
        <ul className="mt-3 space-y-1">
          {entries.map((entry) => {
            const current = entry.response.id === selectedId;
            const answered = entry.response.status === "answered";
            return (
              <li key={entry.response.id}>
                <button
                  type="button"
                  onClick={() => onSelect(entry.response.id)}
                  aria-current={current ? "true" : undefined}
                  className={cx(
                    "w-full rounded-lg px-3 py-2 text-left transition-colors",
                    current ? "bg-accent-soft" : "hover:bg-subtle",
                  )}
                >
                  <span className={cx("line-clamp-2 text-sm", current ? "font-medium text-ink" : "text-ink-2")}>{renderRedacted(entry.response.question)}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
                    <span
                      aria-hidden="true"
                      className={cx("inline-block size-1.5 rounded-full", answered ? "bg-good" : "bg-warn")}
                    />
                    {ANSWER_STATUS_LABEL[entry.response.status]} · {orderLabel(entry.orderId)} · {formatTime(entry.askedAt)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
