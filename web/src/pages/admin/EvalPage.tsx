import type { EvalRunSummary } from "@cs/shared";
import { useState } from "react";
import { isApiRequestError } from "../../api/errors";
import { Link } from "react-router";
import { EvalComparison } from "../../components/charts/EvalComparison";
import { Meter, StatTile } from "../../components/charts/Figures";
import { PageHeader, SectionTitle } from "../../components/ui/PageHeader";
import { Skeleton, SkeletonRows } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, Td, Th } from "../../components/ui/Table";
import { AlertIcon, ChartIcon, ShieldIcon } from "../../components/ui/icons";
import { useEvalRuns, usePiiReport } from "../../hooks/queries";
import { formatDateTime, formatNumber, formatPercent } from "../../lib/format";
import { PII_LABEL } from "../../lib/labels";

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : formatPercent(v, 1));

function RunsTable({ runs, highlightId, onHighlight }: { runs: EvalRunSummary[]; highlightId: string | null; onHighlight: (id: string) => void }) {
  return (
    <DataTable label="ผลการทดสอบแต่ละรอบ">
      <thead>
        <tr>
          <Th>รอบทดสอบ</Th>
          <Th>วิธีค้นหา</Th>
          <Th>Embedding</Th>
          <Th>โมเดลตอบ</Th>
          <Th className="text-right">Recall@5</Th>
          <Th className="text-right">MRR</Th>
          <Th className="text-right">คำตอบถูก</Th>
          <Th className="text-right">ไม่พบข้อมูลถูก</Th>
          <Th className="text-right">ข้อมูลผิดหลุด</Th>
          <Th className="text-right">อ้างอิงตรวจผ่าน</Th>
          <Th className="text-right">พร้อมส่งลูกค้า</Th>
          <Th>เวลา</Th>
        </tr>
      </thead>
      <tbody>
        {runs.map((r) => {
          const active = r.id === highlightId;
          return (
            <tr key={r.id} className={active ? "bg-accent-soft/60" : "hover:bg-subtle/60"}>
              <Td className="min-w-[14rem]">
                <Link to={`/admin/eval/${r.id}`} className="font-medium text-ink hover:text-accent-ink hover:underline">
                  {r.label}
                </Link>
                <span className="block text-xs text-ink-3">
                  {formatNumber(r.question_count)} คำถาม ·{" "}
                  <button type="button" onClick={() => onHighlight(r.id)} className="text-accent-ink hover:underline" aria-pressed={active}>
                    {active ? "กำลังเน้นในกราฟ" : "เน้นในกราฟ"}
                  </button>
                </span>
              </Td>
              <Td className="font-mono text-xs">{r.search_mode}</Td>
              <Td className="font-mono text-xs">{r.embedder}</Td>
              <Td className="font-mono text-xs">{r.answer_model ?? "— (เฉพาะการค้นหา)"}</Td>
              <Td className="text-right">{pct(r.retrieval.recall_at_5)}</Td>
              <Td className="text-right">{r.retrieval.mrr.toFixed(3)}</Td>
              <Td className="text-right">{pct(r.answer?.answer_accuracy)}</Td>
              <Td className="text-right">{pct(r.answer?.not_found_accuracy)}</Td>
              <Td className="text-right">{pct(r.answer?.leakage_rate)}</Td>
              <Td className="text-right">{pct(r.answer?.citation_verified_rate)}</Td>
              <Td className="text-right">{pct(r.answer?.reply_style_rate)}</Td>
              <Td className="whitespace-nowrap">{formatDateTime(r.created_at)}</Td>
            </tr>
          );
        })}
      </tbody>
    </DataTable>
  );
}

interface RecallRow {
  key: string;
  label: string;
  planted: number;
  removed: number;
}

/** One meter per row: removed vs planted, with the misses called out. */
function RecallRows({ rows, label }: { rows: RecallRow[]; label: string }) {
  return (
    <ul className="space-y-4" aria-label={label}>
      {rows.map((row) => {
        const ratio = row.planted === 0 ? 1 : row.removed / row.planted;
        const missed = row.planted - row.removed;
        return (
          <li key={row.key} className="grid gap-1.5 sm:grid-cols-[10rem_minmax(0,1fr)_14rem] sm:items-center sm:gap-4">
            <span className="text-sm font-medium text-ink">{row.label}</span>
            <Meter
              ratio={ratio}
              label={`ลบข้อมูลได้: ${row.label}`}
              valueText={`ลบได้ ${row.removed} จาก ${row.planted} (${formatPercent(ratio, 1)})`}
            />
            <span className="text-sm text-ink-2 tabular-nums">
              ลบได้ {formatNumber(row.removed)}/{formatNumber(row.planted)} ({formatPercent(ratio, 1)})
              {missed > 0 ? (
                <span className="ml-2 inline-flex items-center gap-1 text-warn-ink">
                  <AlertIcon className="size-3.5" />
                  หลุด {missed}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const DIFFICULTY_LABEL = { standard: "กรณีทั่วไป", hard: "กรณียาก" } as const;

function PiiSection() {
  const report = usePiiReport();
  return (
    <section aria-labelledby="pii-title" className="mt-10">
      <SectionTitle id="pii-title">การลบข้อมูลส่วนตัวจากแชทเก่า</SectionTitle>
      <p className="mb-4 max-w-3xl text-sm text-ink-3">
        ชุดแชทตัวอย่างถูกฝังข้อมูลส่วนตัวไว้โดยรู้ค่าที่แน่นอน (ground truth) ระบบวัดว่าตัวลบข้อมูลหาเจอกี่รายการ Recall คือสัดส่วนที่ลบได้จากที่ฝังไว้ทั้งหมด
      </p>
      {report.isPending ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" role="status" aria-label="กำลังโหลด">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-[14px]" />
          ))}
        </div>
      ) : report.isError ? (
        <div className="card">
          {isApiRequestError(report.error) && report.error.code === "NOT_FOUND" ? (
            // The server answers 404 until the seed script has measured the chats.
            <EmptyState title="ยังไม่มีรายงานการลบข้อมูลส่วนตัว" icon={<ShieldIcon className="size-5" />}>
              รัน <code className="font-mono">npm --prefix server run seed</code> เพื่อสร้างรายงาน
            </EmptyState>
          ) : (
            <ErrorState error={report.error} onRetry={() => void report.refetch()} />
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile label="แชทที่ตรวจ" value={formatNumber(report.data.chats_scanned)} />
            <StatTile label="ข้อมูลส่วนตัวที่ฝังไว้" value={formatNumber(report.data.pii_planted)} />
            <StatTile
              label="Recall (ลบได้)"
              value={formatPercent(report.data.recall, 1)}
              sub={`${formatNumber(report.data.pii_removed)} จาก ${formatNumber(report.data.pii_planted)} รายการ`}
            />
            <StatTile label="ลบเกิน (ไม่ใช่ข้อมูลส่วนตัว)" value={formatNumber(report.data.false_positives)} sub="false positive" />
          </div>
          <div className="card mt-4 p-5">
            <h3 className="mb-4 text-sm font-semibold text-ink">แยกตามประเภทข้อมูล</h3>
            <RecallRows
              label="แยกตามประเภทข้อมูล"
              rows={report.data.by_type.map((t) => ({ key: t.type, label: PII_LABEL[t.type], planted: t.planted, removed: t.removed }))}
            />
          </div>
          <div className="card mt-4 p-5">
            <h3 className="text-sm font-semibold text-ink">แยกตามความยาก</h3>
            <p className="mb-4 text-xs text-ink-3">
              กรณียากคือค่าที่ฝังไว้เพื่อทดสอบตัวลบโดยเฉพาะ เช่น ชื่อเล่นที่ไม่มีคำนำหน้า ตัวเลขไทย หรือตัวคั่นแปลก ๆ
            </p>
            <RecallRows
              label="แยกตามความยาก"
              rows={report.data.by_difficulty.map((d) => ({
                key: d.difficulty,
                label: DIFFICULTY_LABEL[d.difficulty],
                planted: d.planted,
                removed: d.removed,
              }))}
            />
          </div>
        </>
      )}
    </section>
  );
}

export function EvalPage() {
  const runs = useEvalRuns();
  const [highlight, setHighlight] = useState<string | null>(null);
  const highlightId = highlight ?? runs.data?.[0]?.id ?? null;

  return (
    <>
      <PageHeader
        title="ผลทดสอบความแม่นยำ"
        description="ชุดคำถามทดสอบที่รู้คำตอบล่วงหน้า (รวมคำถามที่ไม่มีในข้อมูล คำถามกับดักข้ามคำสั่งซื้อ และคำถามที่มีข้อมูลส่วนตัว) ใช้เทียบวิธีค้นหา โมเดล embedding และโมเดลตอบคำถาม"
      />

      {runs.isPending ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-56 rounded-xl" />
            ))}
          </div>
          <div className="card p-5">
            <SkeletonRows rows={5} />
          </div>
        </div>
      ) : runs.isError ? (
        <div className="card">
          <ErrorState error={runs.error} onRetry={() => void runs.refetch()} />
        </div>
      ) : runs.data.length === 0 ? (
        <div className="card">
          <EmptyState title="ยังไม่มีผลการทดสอบ" icon={<ChartIcon className="size-5" />}>
            รัน <code className="font-mono">npm --prefix server run eval</code> เพื่อสร้างผลรอบแรก
          </EmptyState>
        </div>
      ) : (
        <>
          <section aria-labelledby="compare-title">
            <SectionTitle
              id="compare-title"
              aside={
                <span className="inline-flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-4 rounded-r-[3px] bg-viz-accent" aria-hidden="true" />
                    รอบที่เลือก
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-4 rounded-r-[3px] bg-viz-muted" aria-hidden="true" />
                    รอบอื่น
                  </span>
                </span>
              }
            >
              เปรียบเทียบแต่ละรอบ
            </SectionTitle>
            <EvalComparison runs={runs.data} highlightId={highlightId} />
            <p className="mt-2 text-xs text-ink-3">ตัวเลขทุกค่าอยู่ในตารางด้านล่างด้วย กด “เน้นในกราฟ” เพื่อเปลี่ยนรอบที่ไฮไลต์</p>
          </section>

          <section aria-labelledby="runs-title" className="mt-8">
            <SectionTitle id="runs-title" aside="กดชื่อรอบเพื่อดูผลรายคำถาม">
              ทุกรอบการทดสอบ
            </SectionTitle>
            <div className="card">
              <RunsTable runs={runs.data} highlightId={highlightId} onHighlight={setHighlight} />
            </div>
          </section>
        </>
      )}

      <PiiSection />

      <p className="mt-8 flex items-start gap-2 text-sm text-ink-3">
        <ShieldIcon className="mt-0.5 size-4 shrink-0" />
        ข้อมูลรั่ว (leakage) วัดจากข้อความต้องห้ามในคำตอบ และเลขคำสั่งซื้ออื่นที่ไม่ใช่คำสั่งซื้อที่เลือก ค่านี้ควรเป็น 0%
      </p>
    </>
  );
}
