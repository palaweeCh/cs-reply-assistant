import type { CandidateStatus, SalesChannel } from "@cs/shared";
import { SelectField } from "../../components/ui/Fields";
import { Link } from "react-router";
import { ReadOnlyNotice } from "../../components/ReadOnlyNotice";
import { Badge } from "../../components/ui/Badge";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { Segmented } from "../../components/ui/Segmented";
import { SkeletonRows } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { ChevronRightIcon, ReviewIcon } from "../../components/ui/icons";
import { useCandidates, useStats } from "../../hooks/queries";
import { useSearchState } from "../../hooks/useSearchState";
import { formatDateTime } from "../../lib/format";
import { CANDIDATE_STATUSES, CANDIDATE_STATUS_LABEL, SALES_CHANNELS, SALES_CHANNEL_LABEL, SALES_CHANNEL_VIA } from "../../lib/labels";
import { renderRedacted } from "../../lib/transcript";

const PAGE_SIZE = 20;

export function statusTone(status: CandidateStatus) {
  return status === "pending" ? "warn" : status === "approved" ? "good" : "neutral";
}

export function ReviewQueuePage() {
  const search = useSearchState();
  const stats = useStats();
  const raw = search.get("status");
  const status: CandidateStatus = (CANDIDATE_STATUSES as string[]).includes(raw) ? (raw as CandidateStatus) : "pending";

  const rawChannel = search.get("channel");
  const channel = SALES_CHANNELS.includes(rawChannel as SalesChannel) ? (rawChannel as SalesChannel) : undefined;
  const list = useCandidates({ status, channel, page: search.page, page_size: PAGE_SIZE });

  return (
    <>
      <PageHeader
        title="คิวตรวจแชท"
        description="ระบบลบข้อมูลส่วนตัว (รวมที่อยู่) ออกจากแชทเก่ากับลูกค้า แล้วสรุปเป็นคู่คำถาม–คำตอบ คนต้องตรวจก่อนทุกครั้ง เพราะแชทเก่าอาจมีข้อมูลที่ล้าสมัยหรือแอดมินตอบผิด รายการที่อนุมัติจึงจะถูกนำเข้าฐานความรู้และใช้ตอบลูกค้าทุกคน"
      />

      <div className="mb-4">
        <ReadOnlyNotice detail="เปิดดูทุกรายการได้ แต่ปุ่มอนุมัติและปฏิเสธจะใช้ได้เมื่อใส่ admin token ของเจ้าของระบบ" />
      </div>

      <div className="card">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-end sm:justify-between">
          <Segmented
            label="สถานะ"
            controls="candidate-list"
            value={status}
            onChange={(value) => search.set({ status: value === "pending" ? null : value, page: null })}
            options={CANDIDATE_STATUSES.map((s) => ({
              value: s,
              label: CANDIDATE_STATUS_LABEL[s],
              count: stats.data?.candidates_by_status[s],
            }))}
          />
          <div className="sm:w-56">
            <SelectField label="ช่องทางแชท" value={channel ?? ""} onChange={(e) => search.set({ channel: e.target.value || null, page: null })}>
              <option value="">ทุกช่องทาง</option>
              {SALES_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {SALES_CHANNEL_LABEL[c]}
                </option>
              ))}
            </SelectField>
          </div>
        </div>

        <div id="candidate-list" role="tabpanel" aria-label={CANDIDATE_STATUS_LABEL[status]} className="p-4">
          {list.isPending ? (
            <SkeletonRows rows={6} />
          ) : list.isError ? (
            <ErrorState error={list.error} onRetry={() => void list.refetch()} />
          ) : list.data.items.length === 0 ? (
            <EmptyState title={`ไม่มีรายการ${CANDIDATE_STATUS_LABEL[status]}`} icon={<ReviewIcon className="size-5" />}>
              {status === "pending" ? "ตรวจครบทุกรายการแล้ว" : "ลองเลือกสถานะอื่น"}
            </EmptyState>
          ) : (
            <div className={list.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}>
              <ul className="divide-y divide-line">
                {list.data.items.map((c) => (
                  <li key={c.id}>
                    <Link to={`/admin/review/${c.id}`} className="group flex items-start gap-3 rounded-lg px-2 py-3 hover:bg-subtle/60">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-ink-3">
                          <Badge tone={statusTone(c.status)}>{CANDIDATE_STATUS_LABEL[c.status]}</Badge>
                          <Badge>แชท{SALES_CHANNEL_VIA[c.channel]}</Badge>
                          <span className="font-mono">{c.chat_id}</span>
                          <span>{formatDateTime(c.created_at)}</span>
                        </div>
                        <p className="font-medium text-ink group-hover:text-accent-ink">{renderRedacted(c.question)}</p>
                        <p className="mt-0.5 line-clamp-2 text-sm text-ink-3">{renderRedacted(c.answer)}</p>
                        {c.review_note ? <p className="mt-1 text-sm text-ink-2">บันทึก: {c.review_note}</p> : null}
                      </div>
                      <ChevronRightIcon className="mt-1 size-4 shrink-0 text-ink-3" />
                    </Link>
                  </li>
                ))}
              </ul>
              <Pagination page={list.data.page} pageSize={list.data.page_size} total={list.data.total} onPage={(page) => search.set({ page })} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
