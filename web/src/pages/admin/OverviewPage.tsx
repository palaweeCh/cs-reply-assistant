import { Link } from "react-router";
import { BarList, Meter, StatTile } from "../../components/charts/Figures";
import { Badge } from "../../components/ui/Badge";
import { PageHeader, SectionTitle } from "../../components/ui/PageHeader";
import { Skeleton } from "../../components/ui/Skeleton";
import { ErrorState } from "../../components/ui/States";
import { AlertIcon, ChevronRightIcon } from "../../components/ui/icons";
import { useHealth, useStats } from "../../hooks/queries";
import { formatNumber, formatPercent, formatUsd } from "../../lib/format";
import { CANDIDATE_STATUSES, CANDIDATE_STATUS_LABEL, SEARCH_MODE_LABEL, SOURCE_TYPES, SOURCE_TYPE_LABEL } from "../../lib/labels";

function HealthCard() {
  const health = useHealth();
  return (
    <section className="card p-5" aria-labelledby="health-title">
      <SectionTitle id="health-title">การตั้งค่าที่ใช้อยู่</SectionTitle>
      {health.isPending ? (
        <div className="space-y-2" role="status" aria-label="กำลังโหลด">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      ) : health.isError ? (
        <ErrorState error={health.error} onRetry={() => void health.refetch()} className="py-4" />
      ) : (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <dt className="text-ink-3">โมเดลตอบคำถาม</dt>
          <dd className="font-mono text-ink">{health.data.llm_provider}</dd>
          <dt className="text-ink-3">โมเดล embedding</dt>
          <dd className="font-mono text-ink">{health.data.embedder}</dd>
          <dt className="text-ink-3">วิธีค้นหา</dt>
          <dd className="text-ink">
            {SEARCH_MODE_LABEL[health.data.search_mode]} <span className="font-mono text-ink-3">({health.data.search_mode})</span>
          </dd>
          <dt className="text-ink-3">เวอร์ชันดัชนี</dt>
          <dd className="font-mono text-ink">{health.data.index_version}</dd>
        </dl>
      )}
    </section>
  );
}

export function OverviewPage() {
  const stats = useStats();

  return (
    <>
      <PageHeader
        title="ภาพรวมระบบ"
        description="ตัวเลขสดจากฐานข้อมูลของเดโมนี้ ผู้เยี่ยมชมดูได้ทุกหน้า แต่แก้ไขได้เฉพาะเจ้าของระบบ"
      />

      {stats.isPending ? (
        <div className="space-y-6" role="status" aria-label="กำลังโหลด">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 rounded-[14px]" />
            ))}
          </div>
          <Skeleton className="h-48 rounded-[14px]" />
        </div>
      ) : stats.isError ? (
        <div className="card">
          <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
        </div>
      ) : (
        (() => {
          const s = stats.data;
          const totalDocs = SOURCE_TYPES.reduce((sum, t) => sum + s.documents_by_type[t], 0);
          const budgetRatio = s.monthly_budget_usd > 0 ? s.cost_this_month_usd / s.monthly_budget_usd : 0;
          return (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <StatTile label="คำถามวันนี้" value={formatNumber(s.questions_today)} sub="นับตามวันเวลาไทย" />
                <StatTile label="คำถามทั้งหมด" value={formatNumber(s.questions_total)} />
                <StatTile label="ตอบว่าไม่พบข้อมูล" value={formatPercent(s.not_found_rate)} sub="ของคำถามทั้งหมด" />
                <StatTile
                  label="ฟีดแบ็กเชิงบวก"
                  value={s.positive_feedback_rate === null ? "—" : formatPercent(s.positive_feedback_rate)}
                  sub={s.positive_feedback_rate === null ? "ยังไม่มีใครให้คะแนน" : "ของคำตอบที่ได้รับคะแนน"}
                />
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <section className="card p-5" aria-labelledby="cost-title">
                  <SectionTitle id="cost-title">ค่าใช้จ่าย AI เดือนนี้</SectionTitle>
                  <p className="text-2xl font-semibold text-ink">
                    {formatUsd(s.cost_this_month_usd)}{" "}
                    <span className="text-base font-normal text-ink-3">จากงบ {formatUsd(s.monthly_budget_usd)}</span>
                  </p>
                  <div className="mt-3">
                    <Meter
                      ratio={budgetRatio}
                      label="ค่าใช้จ่ายเทียบกับงบรายเดือน"
                      valueText={`ใช้ไป ${formatPercent(budgetRatio)} ของงบ`}
                    />
                  </div>
                  <p className="mt-2 text-sm text-ink-3">
                    ใช้ไป {formatPercent(budgetRatio)} ของงบ ถ้าเกินงบ ระบบจะตอบได้เฉพาะคำถามที่มีคำตอบเก็บไว้ในแคชแล้ว
                  </p>
                  {budgetRatio >= 0.8 ? (
                    <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-warn-ink">
                      <AlertIcon className="size-4" />
                      ใกล้ถึงงบของเดือนนี้แล้ว
                    </p>
                  ) : null}
                </section>

                <section className="card p-5" aria-labelledby="docs-title">
                  <SectionTitle
                    id="docs-title"
                    aside={
                      <>
                        {formatNumber(totalDocs)} เอกสาร · {formatNumber(s.chunks)} chunk · {formatNumber(s.orders)} คำสั่งซื้อตัวอย่าง
                      </>
                    }
                  >
                    เอกสารในฐานความรู้
                  </SectionTitle>
                  <BarList
                    ariaLabel="จำนวนเอกสารแยกตามประเภท"
                    data={SOURCE_TYPES.map((t) => ({
                      key: t,
                      label: SOURCE_TYPE_LABEL[t],
                      value: s.documents_by_type[t],
                      display: formatNumber(s.documents_by_type[t]),
                    }))}
                  />
                  <p className="mt-3 text-xs text-ink-3">chunk คือข้อความชิ้นย่อยที่ระบบตัดจากเอกสารเพื่อใช้ค้นหา</p>
                  <Link to="/admin/documents" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent-ink hover:underline">
                    ดูเอกสารทั้งหมด
                    <ChevronRightIcon />
                  </Link>
                </section>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <section className="card p-5" aria-labelledby="cand-title">
                  <SectionTitle id="cand-title">Q&A จากแชทเก่า</SectionTitle>
                  <p className="mb-4 text-sm text-ink-3">
                    ระบบสรุปแชทเก่าเป็นคู่คำถาม–คำตอบ แล้วรอคนตรวจ เฉพาะรายการที่อนุมัติเท่านั้นที่เข้าไปอยู่ในฐานความรู้
                  </p>
                  <ul className="grid grid-cols-3 gap-3">
                    {CANDIDATE_STATUSES.map((status) => (
                      <li key={status}>
                        <Link
                          to={`/admin/review?status=${status}`}
                          className="block rounded-xl border border-line px-3 py-3 transition-colors hover:border-accent-ink"
                        >
                          <span className="block text-xl font-semibold text-ink">{formatNumber(s.candidates_by_status[status])}</span>
                          <Badge tone={status === "pending" ? "warn" : status === "approved" ? "good" : "neutral"} className="mt-1">
                            {CANDIDATE_STATUS_LABEL[status]}
                          </Badge>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
                <HealthCard />
              </div>
            </div>
          );
        })()
      )}
    </>
  );
}
