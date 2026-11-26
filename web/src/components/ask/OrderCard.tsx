import type { OrderSection } from "@cs/shared";
import { Link } from "react-router";
import { useOrder } from "../../hooks/queries";
import { formatDateTime, formatNumber } from "../../lib/format";
import { SALES_CHANNEL_VIA, sectionHeading } from "../../lib/labels";
import { Badge } from "../ui/Badge";
import { Skeleton } from "../ui/Skeleton";
import { ErrorState } from "../ui/States";
import { ChevronRightIcon, InfoIcon } from "../ui/icons";
import { OrderStatusBadge } from "./OrderPicker";

const KEY_SECTIONS = ["items", "payment", "shipping"];

/** The sections a CS agent checks first; falls back to the first three if the ids ever change. */
function keySections(sections: OrderSection[]): OrderSection[] {
  const keyed = sections.filter((s) => KEY_SECTIONS.includes(s.section_id));
  return keyed.length > 0 ? keyed : sections.slice(0, 3);
}

/** Compact view of the chosen order: status, items, payment and shipping (with the tracking number). */
export function OrderCard({ orderId }: { orderId: string | null }) {
  const order = useOrder(orderId);

  if (orderId === null) {
    return (
      <div className="flex gap-3 rounded-xl border border-dashed border-line-strong px-4 py-3 text-sm text-ink-2">
        <InfoIcon className="mt-0.5 size-4 shrink-0 text-ink-3" />
        <p>
          ไม่ได้เลือกคำสั่งซื้อ ระบบจะใช้เฉพาะ <strong className="font-medium text-ink">ข้อมูลกลาง</strong> (นโยบายร้าน สินค้า และ FAQ)
          ถ้าลูกค้าถามเรื่องคำสั่งซื้อของตัวเอง เช่น ของถึงเมื่อไหร่ หรือขอคืนเงิน ให้เลือกคำสั่งซื้อก่อน
        </p>
      </div>
    );
  }

  if (order.isPending) {
    return (
      <div className="space-y-3 rounded-xl border border-line p-4" role="status" aria-label="กำลังโหลดคำสั่งซื้อ">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-4 w-1/3" />
        <div className="grid gap-2 sm:grid-cols-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      </div>
    );
  }

  if (order.isError) {
    return (
      <div className="rounded-xl border border-line">
        <ErrorState error={order.error} onRetry={() => void order.refetch()} className="py-6" />
      </div>
    );
  }

  const data = order.data;
  return (
    <section aria-labelledby="order-card-title" className="rounded-xl border border-line bg-subtle/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="order-card-title" className="font-mono font-semibold text-ink">
            {data.id}
          </h2>
          <p className="text-sm text-ink-3">
            สั่งเมื่อ {formatDateTime(data.ordered_at)} · {SALES_CHANNEL_VIA[data.channel]}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <OrderStatusBadge order={data} />
          <Badge>{formatNumber(data.item_count)} ชิ้น</Badge>
          <Badge>{formatNumber(data.total_thb)} บาท</Badge>
        </div>
      </div>
      <dl className="mt-3 grid gap-2 sm:grid-cols-3">
        {keySections(data.sections).map((s) => (
          <div key={s.section_id} className="rounded-lg border border-line bg-surface px-3 py-2">
            <dt className="text-xs font-medium text-ink-3">{sectionHeading(s.title)}</dt>
            <dd className="line-clamp-3 text-sm whitespace-pre-line text-ink-2" title={s.content}>
              {s.content}
            </dd>
          </div>
        ))}
      </dl>
      <Link
        to={`/orders/${encodeURIComponent(data.id)}`}
        className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent-ink underline-offset-2 hover:underline"
      >
        ดูคำสั่งซื้อทั้งหมด ({data.sections.length} หัวข้อ)
        <ChevronRightIcon />
      </Link>
    </section>
  );
}
