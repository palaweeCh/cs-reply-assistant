import type { EvalRunSummary } from "@cs/shared";
import { useId } from "react";
import { cx } from "../../lib/cx";
import { formatPercent } from "../../lib/format";
import { MarkTooltip } from "./Figures";

export interface MetricDef {
  key: string;
  label: string;
  help: string;
  lowerIsBetter?: boolean;
  get: (run: EvalRunSummary) => number | null;
}

export const EVAL_METRICS: MetricDef[] = [
  { key: "recall_at_5", label: "Recall@5", help: "แหล่งข้อมูลที่ถูกต้องอยู่ใน 5 อันดับแรก", get: (r) => r.retrieval.recall_at_5 },
  { key: "mrr", label: "MRR", help: "แหล่งที่ถูกต้องอันแรกอยู่อันดับต้นแค่ไหน (1 = อันดับแรกเสมอ)", get: (r) => r.retrieval.mrr },
  { key: "answer_accuracy", label: "คำตอบถูกต้อง", help: "ข้อที่มีคำตอบ ตอบครบตามที่คาด", get: (r) => r.answer?.answer_accuracy ?? null },
  { key: "not_found_accuracy", label: "ตอบ “ไม่พบข้อมูล” ถูก", help: "ข้อที่ไม่มีในข้อมูล ตอบว่าไม่พบข้อมูล", get: (r) => r.answer?.not_found_accuracy ?? null },
  { key: "leakage_rate", label: "ข้อมูลผิดหลุดในคำตอบ", help: "คำตอบมีข้อความต้องห้าม เช่น เลขคำสั่งซื้ออื่น", lowerIsBetter: true, get: (r) => r.answer?.leakage_rate ?? null },
  { key: "citation_verified_rate", label: "อ้างอิงตรวจผ่าน", help: "ข้อที่ตอบแล้วอ้างอิงตรวจผ่านทุกแหล่ง", get: (r) => r.answer?.citation_verified_rate ?? null },
  { key: "reply_style_rate", label: "พร้อมส่งลูกค้า", help: "ข้อความตอบผ่านเกณฑ์ส่งลูกค้าได้ทันที", get: (r) => r.answer?.reply_style_rate ?? null },
];

/**
 * Small multiples, one panel per metric, one bar per run. Emphasis form: the highlighted run wears the
 * accent hue and every other run is gray, so the colour never has to encode run identity — the run label
 * sits on every row. All panels share the same 0–100% scale.
 */
export function EvalComparison({ runs, highlightId }: { runs: EvalRunSummary[]; highlightId: string | null }) {
  const titleId = useId();
  return (
    <figure aria-labelledby={titleId} className="m-0">
      <figcaption id={titleId} className="sr-only">
        เปรียบเทียบตัวชี้วัดของการทดสอบแต่ละรอบ ทุกช่องใช้สเกล 0 ถึง 100 เปอร์เซ็นต์
      </figcaption>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {EVAL_METRICS.map((metric) => (
          <section key={metric.key} className="rounded-xl border border-line bg-surface p-4" aria-label={metric.label}>
            <h3 className="text-sm font-semibold text-ink">{metric.label}</h3>
            <p className="mb-3 text-xs text-ink-3">
              {metric.help} · {metric.lowerIsBetter ? "ยิ่งต่ำยิ่งดี" : "ยิ่งสูงยิ่งดี"}
            </p>
            <ul className="space-y-2">
              {runs.map((run) => {
                const value = metric.get(run);
                const emphasized = run.id === highlightId;
                return (
                  <li key={run.id}>
                    <span className={cx("block truncate text-xs", emphasized ? "font-medium text-ink" : "text-ink-3")} title={run.label}>
                      {run.label}
                    </span>
                    {value === null ? (
                      <span className="block py-0.5 text-xs text-ink-3">
                        {run.answer === null ? "— ทดสอบเฉพาะการค้นหา" : "— รอบนี้ยังไม่ได้วัดค่านี้"}
                      </span>
                    ) : (
                      <span
                        className="group relative flex items-center gap-2"
                        tabIndex={0}
                        role="img"
                        aria-label={`${metric.label} ของ ${run.label}: ${formatPercent(value, 1)}`}
                      >
                        <span className="relative h-2.5 flex-1">
                          {/* gridlines at 50% and 100% sit behind the bar */}
                          <span className="absolute inset-y-[-3px] left-1/2 w-px bg-viz-grid" aria-hidden="true" />
                          <span className="absolute inset-y-[-3px] right-0 w-px bg-viz-grid" aria-hidden="true" />
                          <span
                            className={cx(
                              "absolute inset-y-0 left-0 rounded-r-[4px] transition-opacity group-hover:opacity-80",
                              emphasized ? "bg-viz-accent" : "bg-viz-muted",
                            )}
                            style={{ width: `${value * 100}%`, minWidth: value > 0 ? 3 : 0 }}
                          />
                        </span>
                        <span className={cx("w-12 shrink-0 text-right text-xs tabular-nums", emphasized ? "font-semibold text-ink" : "text-ink-2")}>
                          {formatPercent(value)}
                        </span>
                        <MarkTooltip value={formatPercent(value, 1)} label={run.label} />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="relative mt-1.5 mr-14 h-4 text-[11px] text-ink-3 tabular-nums" aria-hidden="true">
              <span className="absolute left-0">0%</span>
              <span className="absolute left-1/2 -translate-x-1/2">50%</span>
              <span className="absolute right-0 translate-x-1/2">100%</span>
            </div>
          </section>
        ))}
      </div>
    </figure>
  );
}
