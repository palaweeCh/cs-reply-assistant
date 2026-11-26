import { Link, useParams } from "react-router";
import { OrderStatusBadge } from "../components/ask/OrderPicker";
import { Badge } from "../components/ui/Badge";
import { PageHeader } from "../components/ui/PageHeader";
import { SkeletonRows } from "../components/ui/Skeleton";
import { ErrorState } from "../components/ui/States";
import { ChatIcon, ChevronLeftIcon } from "../components/ui/icons";
import { useOrder } from "../hooks/queries";
import { formatDateTime, formatNumber } from "../lib/format";
import { SALES_CHANNEL_VIA, sectionHeading } from "../lib/labels";

export function OrderPage() {
  const { orderId = "" } = useParams();
  const order = useOrder(orderId);
  const askLink = `/?order=${encodeURIComponent(orderId)}`;

  return (
    <>
      <Link to={askLink} className="mb-4 inline-flex items-center gap-1 text-sm text-accent-ink hover:underline">
        <ChevronLeftIcon />
        กลับไปหน้าตอบลูกค้า
      </Link>
      {order.isPending ? (
        <div className="card p-5">
          <SkeletonRows rows={6} />
        </div>
      ) : order.isError ? (
        <div className="card">
          <ErrorState error={order.error} onRetry={() => void order.refetch()} />
        </div>
      ) : (
        <>
          <PageHeader
            eyebrow="คำสั่งซื้อตัวอย่าง (ข้อมูลสมมติ)"
            title={order.data.id}
            description="ทุกหัวข้อด้านล่างแปลงมาจากข้อมูลคำสั่งซื้อ และเป็นข้อความชุดเดียวกับที่โมเดลเห็นตอนร่างคำตอบเรื่องคำสั่งซื้อนี้"
            actions={
              <Link
                to={askLink}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-accent px-4 font-medium text-on-accent hover:bg-accent-hover"
              >
                <ChatIcon />
                ตอบเรื่องคำสั่งซื้อนี้
              </Link>
            }
          />
          <div className="mb-6 flex flex-wrap gap-2">
            <OrderStatusBadge order={order.data} />
            <Badge>สั่งเมื่อ {formatDateTime(order.data.ordered_at)}</Badge>
            <Badge>{SALES_CHANNEL_VIA[order.data.channel]}</Badge>
            <Badge>{formatNumber(order.data.item_count)} ชิ้น</Badge>
            <Badge tone="accent">รวม {formatNumber(order.data.total_thb)} บาท</Badge>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {order.data.sections.map((s) => (
              <section key={s.section_id} className="card p-5" aria-labelledby={`sec-${s.section_id}`}>
                <h2 id={`sec-${s.section_id}`} className="font-semibold text-ink">
                  {sectionHeading(s.title)}
                </h2>
                <p className="mt-1.5 text-[15px] whitespace-pre-line text-ink-2">{s.content}</p>
                <p className="mt-3 font-mono text-xs break-all text-ink-3">{s.source_ref}</p>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
