import { Badge } from "../../components/ui/Badge";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { SkeletonRows } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState, Notice } from "../../components/ui/States";
import { DataTable, Td, Th } from "../../components/ui/Table";
import { BoltIcon, ListIcon, LockIcon, ThumbDownIcon, ThumbUpIcon } from "../../components/ui/icons";
import { useQueryLog } from "../../hooks/queries";
import { orderLabel } from "../../lib/brand";
import { useSearchState } from "../../hooks/useSearchState";
import { formatDateTime, formatLatency, formatUsd } from "../../lib/format";
import { ANSWER_STATUS_LABEL } from "../../lib/labels";
import { cx } from "../../lib/cx";
import { renderRedacted } from "../../lib/transcript";
import { useAdminAuth } from "../../state/AdminAuth";

const PAGE_SIZE = 20;
export const HIDDEN_QUESTION = "ซ่อนไว้ — แสดงเฉพาะผู้ดูแลระบบ";

export function QueryLogPage() {
  const auth = useAdminAuth();
  const search = useSearchState();
  const log = useQueryLog({ page: search.page, page_size: PAGE_SIZE });

  return (
    <>
      <PageHeader
        title="ประวัติคำถาม"
        description="ทุกคำถามที่ถูกถามในเดโมนี้ ใหม่สุดก่อน ระบบเก็บเฉพาะคำถามที่ลบข้อมูลส่วนตัวแล้ว และไม่เก็บ IP ของผู้ถาม"
      />
      {auth.isAdmin ? null : (
        <Notice tone="neutral" icon={<LockIcon />} className="mb-4">
          คำถามของผู้เยี่ยมชมคนอื่นไม่แสดงต่อสาธารณะ แม้จะลบข้อมูลส่วนตัวแล้ว เพราะการลบแบบใช้กฎอาจจับชื่อได้ไม่ครบทุกกรณี
          ผู้ดูแลระบบที่ใส่ admin token จะเห็นข้อความคำถาม
        </Notice>
      )}
      <div className="card p-4">
        {log.isPending ? (
          <SkeletonRows rows={10} />
        ) : log.isError ? (
          <ErrorState error={log.error} onRetry={() => void log.refetch()} />
        ) : log.data.items.length === 0 ? (
          <EmptyState title="ยังไม่มีข้อความเข้ามา" icon={<ListIcon className="size-5" />}>
            ข้อความลูกค้าจากหน้า “ตอบลูกค้า” จะแสดงที่นี่
          </EmptyState>
        ) : (
          <div className={log.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}>
            <DataTable label="ประวัติคำถาม">
              <thead>
                <tr>
                  <Th>เวลา</Th>
                  <Th>คำถาม (ลบข้อมูลส่วนตัวแล้ว)</Th>
                  <Th>ผล</Th>
                  <Th>โมเดล</Th>
                  <Th className="text-right">เวลาตอบ</Th>
                  <Th className="text-right">ค่าใช้จ่าย</Th>
                  <Th>ฟีดแบ็ก</Th>
                </tr>
              </thead>
              <tbody>
                {log.data.items.map((q) => (
                  <tr key={q.id} className="hover:bg-subtle/60">
                    <Td className="whitespace-nowrap">{formatDateTime(q.created_at)}</Td>
                    <Td className="min-w-[16rem]">
                      {q.question === null ? (
                        <span className="text-ink-3 italic">{HIDDEN_QUESTION}</span>
                      ) : (
                        <span className="text-ink">{renderRedacted(q.question)}</span>
                      )}
                      <span className={cx("block text-xs text-ink-3", q.order_id && "font-mono")}>{orderLabel(q.order_id)}</span>
                    </Td>
                    <Td>
                      <span className="flex flex-col items-start gap-1">
                        <Badge tone={q.status === "answered" ? "good" : "warn"}>{ANSWER_STATUS_LABEL[q.status]}</Badge>
                        {q.cached ? (
                          <Badge tone="accent" icon={<BoltIcon className="size-3" />}>
                            แคช
                          </Badge>
                        ) : null}
                      </span>
                    </Td>
                    <Td className="font-mono text-xs whitespace-nowrap">{q.model}</Td>
                    <Td className="text-right whitespace-nowrap">{formatLatency(q.latency_ms)}</Td>
                    <Td className="text-right">{formatUsd(q.cost_usd)}</Td>
                    <Td>
                      {q.feedback === 1 ? (
                        <span className="inline-flex items-center gap-1 text-good-ink">
                          <ThumbUpIcon className="size-4" />
                          มีประโยชน์
                        </span>
                      ) : q.feedback === -1 ? (
                        <span className="inline-flex items-center gap-1 text-bad-ink">
                          <ThumbDownIcon className="size-4" />
                          ไม่มีประโยชน์
                        </span>
                      ) : (
                        <span className="text-ink-3">—</span>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
            <Pagination page={log.data.page} pageSize={log.data.page_size} total={log.data.total} onPage={(page) => search.set({ page })} />
          </div>
        )}
      </div>
    </>
  );
}
