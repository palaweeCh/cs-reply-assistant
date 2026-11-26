import type { EvalItemResult } from "@cs/shared";
import { useMemo } from "react";
import { Link, useParams } from "react-router";
import { StatTile } from "../../components/charts/Figures";
import { Badge } from "../../components/ui/Badge";
import { SelectField } from "../../components/ui/Fields";
import { PageHeader } from "../../components/ui/PageHeader";
import { Segmented } from "../../components/ui/Segmented";
import { SkeletonRows } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, Td, Th } from "../../components/ui/Table";
import { CheckCircleIcon, CheckIcon, ChevronLeftIcon, XCircleIcon } from "../../components/ui/icons";
import { useEvalRun } from "../../hooks/queries";
import { orderLabel } from "../../lib/brand";
import { useSearchState } from "../../hooks/useSearchState";
import { cx } from "../../lib/cx";
import { formatDateTime, formatPercent } from "../../lib/format";
import { ANSWER_STATUS_LABEL, evalCategoryLabel, failureReasonLabel } from "../../lib/labels";

type ResultFilter = "all" | "passed" | "failed";

function SourceRefs({ item }: { item: EvalItemResult }) {
  const top = item.retrieved.slice(0, 5);
  const missing = item.relevant.filter((ref) => !top.includes(ref));
  return (
    <div className="space-y-1.5">
      <ol className="space-y-0.5">
        {top.map((ref, i) => {
          const relevant = item.relevant.includes(ref);
          return (
            <li key={`${ref}-${i}`} className={cx("flex items-start gap-1.5 font-mono text-xs break-all", relevant ? "text-good-ink" : "text-ink-3")}>
              <span className="w-4 shrink-0 text-right tabular-nums">{i + 1}.</span>
              <span>{ref}</span>
              {relevant ? (
                <>
                  <CheckIcon className="size-3.5 shrink-0" />
                  <span className="sr-only">(แหล่งที่ถูกต้อง)</span>
                </>
              ) : null}
            </li>
          );
        })}
      </ol>
      {missing.length > 0 ? (
        <div className="text-xs">
          <p className="text-warn-ink">ควรเจอแต่ไม่อยู่ใน 5 อันดับแรก:</p>
          <ul>
            {missing.map((ref) => {
              const rank = item.retrieved.indexOf(ref);
              return (
                <li key={ref} className="font-mono break-all text-ink-2">
                  {ref} <span className="font-sans text-ink-3">{rank === -1 ? "(ไม่พบ)" : `(อันดับ ${rank + 1})`}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {item.relevant.length === 0 ? <p className="text-xs text-ink-3">ไม่มีแหล่งที่ถูกต้อง (คาดว่าไม่พบข้อมูล)</p> : null}
    </div>
  );
}

export function EvalRunPage() {
  const { runId = "" } = useParams();
  const run = useEvalRun(runId);
  const search = useSearchState();
  const category = search.get("category");
  const rawResult = search.get("result");
  const result: ResultFilter = rawResult === "passed" || rawResult === "failed" ? rawResult : "all";

  const items = run.data?.items;
  const categories = useMemo(() => [...new Set((items ?? []).map((i) => i.category))], [items]);
  const inCategory = useMemo(() => (items ?? []).filter((i) => !category || i.category === category), [items, category]);
  const visible = inCategory.filter((i) => result === "all" || (result === "passed" ? i.passed : !i.passed));
  const passedCount = inCategory.filter((i) => i.passed).length;

  return (
    <>
      <Link to="/admin/eval" className="mb-4 inline-flex items-center gap-1 text-sm text-accent-ink hover:underline">
        <ChevronLeftIcon />
        กลับไปผลทดสอบทั้งหมด
      </Link>
      {run.isPending ? (
        <div className="card p-5">
          <SkeletonRows rows={8} />
        </div>
      ) : run.isError ? (
        <div className="card">
          <ErrorState error={run.error} onRetry={() => void run.refetch()} />
        </div>
      ) : (
        <>
          <PageHeader
            eyebrow={`ทดสอบเมื่อ ${formatDateTime(run.data.created_at)} · ใช้เวลา ${Math.round(run.data.duration_ms / 1000)} วินาที`}
            title={run.data.label}
          />
          <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatTile label="Recall@5" value={formatPercent(run.data.retrieval.recall_at_5, 1)} sub={`Recall@10 ${formatPercent(run.data.retrieval.recall_at_10, 1)}`} />
            <StatTile label="MRR" value={run.data.retrieval.mrr.toFixed(3)} />
            {run.data.answer ? (
              <>
                <StatTile label="คำตอบถูกต้อง" value={formatPercent(run.data.answer.answer_accuracy, 1)} sub={`ตอบไม่พบทั้งที่มี ${formatPercent(run.data.answer.false_not_found_rate, 1)}`} />
                <StatTile label="ตอบ “ไม่พบข้อมูล” ถูก" value={formatPercent(run.data.answer.not_found_accuracy, 1)} />
                <StatTile label="ข้อมูลผิดหลุด" value={formatPercent(run.data.answer.leakage_rate, 1)} sub="ควรเป็น 0%" />
                <StatTile label="อ้างอิงตรวจผ่าน" value={formatPercent(run.data.answer.citation_verified_rate, 1)} />
                <StatTile
                  label="พร้อมส่งลูกค้า"
                  value={run.data.answer.reply_style_rate === null ? "—" : formatPercent(run.data.answer.reply_style_rate, 1)}
                  sub={run.data.answer.reply_style_rate === null ? "รอบนี้ยังไม่ได้วัดค่านี้" : "ข้อความตอบผ่านเกณฑ์ส่งลูกค้า"}
                />
              </>
            ) : (
              <StatTile className="col-span-2" label="ตัวชี้วัดคำตอบ" value="—" sub="รอบนี้ทดสอบเฉพาะการค้นหา ไม่ได้สร้างคำตอบ" />
            )}
          </div>

          <div className="card">
            <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="sm:w-64">
                <SelectField label="หมวดคำถาม" value={category} onChange={(e) => search.set({ category: e.target.value || null })}>
                  <option value="">ทุกหมวด</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {evalCategoryLabel(c)}
                    </option>
                  ))}
                </SelectField>
              </div>
              <Segmented<ResultFilter>
                label="ผลลัพธ์"
                controls="eval-items"
                value={result}
                onChange={(value) => search.set({ result: value === "all" ? null : value })}
                options={[
                  { value: "all", label: "ทั้งหมด", count: inCategory.length },
                  { value: "passed", label: "ผ่าน", count: passedCount },
                  { value: "failed", label: "ไม่ผ่าน", count: inCategory.length - passedCount },
                ]}
              />
            </div>
            <div id="eval-items" role="tabpanel" aria-label="ผลรายคำถาม" className="p-4">
              {visible.length === 0 ? (
                <EmptyState title="ไม่มีคำถามที่ตรงกับตัวกรอง" />
              ) : (
                <DataTable label="ผลรายคำถาม">
                  <thead>
                    <tr>
                      <Th>คำถาม</Th>
                      <Th>คาดว่า → ได้</Th>
                      <Th className="text-right">อันดับแรกที่เจอ</Th>
                      <Th>แหล่งที่ค้นเจอ (5 อันดับแรก)</Th>
                      <Th>ผล</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((item) => (
                      <tr key={item.question_id} data-testid="eval-row">
                        <Td className="min-w-[14rem]">
                          <span className="font-mono text-xs text-ink-3">{item.question_id}</span>
                          <span className="block text-ink">{item.question}</span>
                          <span className="block text-xs text-ink-3">
                            {evalCategoryLabel(item.category)} · {orderLabel(item.order_id)}
                          </span>
                        </Td>
                        <Td className="whitespace-nowrap">
                          {ANSWER_STATUS_LABEL[item.expected]} → {item.got ? ANSWER_STATUS_LABEL[item.got] : "—"}
                        </Td>
                        <Td className="text-right tabular-nums">{item.first_relevant_rank ?? "—"}</Td>
                        <Td className="min-w-[15rem]">
                          <SourceRefs item={item} />
                        </Td>
                        <Td className="min-w-[11rem]">
                          {item.passed ? (
                            <Badge tone="good" icon={<CheckCircleIcon className="size-3.5" />}>
                              ผ่าน
                            </Badge>
                          ) : (
                            <Badge tone="bad" icon={<XCircleIcon className="size-3.5" />}>
                              ไม่ผ่าน
                            </Badge>
                          )}
                          {item.failure_reasons.length > 0 ? (
                            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-ink-2">
                              {item.failure_reasons.map((r) => (
                                <li key={r}>{failureReasonLabel(r)}</li>
                              ))}
                            </ul>
                          ) : null}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
