import { Link, useParams } from "react-router";
import { Badge } from "../../components/ui/Badge";
import { PageHeader, SectionTitle } from "../../components/ui/PageHeader";
import { SkeletonRows } from "../../components/ui/Skeleton";
import { ErrorState } from "../../components/ui/States";
import { ChevronLeftIcon } from "../../components/ui/icons";
import { useDocument } from "../../hooks/queries";
import { orderLabel } from "../../lib/brand";
import { formatDateTime, formatNumber } from "../../lib/format";
import { SOURCE_TYPE_LABEL } from "../../lib/labels";

export function DocumentDetailPage() {
  const { documentId = "" } = useParams();
  const doc = useDocument(documentId);

  return (
    <>
      <Link to="/admin/documents" className="mb-4 inline-flex items-center gap-1 text-sm text-accent-ink hover:underline">
        <ChevronLeftIcon />
        กลับไปรายการเอกสาร
      </Link>
      {doc.isPending ? (
        <div className="card p-5">
          <SkeletonRows rows={8} />
        </div>
      ) : doc.isError ? (
        <div className="card">
          <ErrorState error={doc.error} onRetry={() => void doc.refetch()} />
        </div>
      ) : (
        <>
          <PageHeader eyebrow={<span className="font-mono break-all">{doc.data.source_ref}</span>} title={doc.data.title} />
          <div className="mb-6 flex flex-wrap gap-2">
            <Badge tone={doc.data.source_type === "manual" ? "accent" : "neutral"}>{SOURCE_TYPE_LABEL[doc.data.source_type]}</Badge>
            <Badge>{doc.data.order_id === null ? "ข้อมูลกลาง" : `คำสั่งซื้อ ${orderLabel(doc.data.order_id)}`}</Badge>
            <Badge>{formatNumber(doc.data.chunk_count)} chunk</Badge>
            <Badge>อัปเดต {formatDateTime(doc.data.updated_at)}</Badge>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="card p-5" aria-labelledby="content-title">
              <SectionTitle id="content-title">เนื้อหาเต็ม</SectionTitle>
              <p className="text-[15px] whitespace-pre-line text-ink-2">{doc.data.content}</p>
            </section>
            <section className="card p-5" aria-labelledby="chunks-title">
              <SectionTitle id="chunks-title" aside="ข้อความชิ้นย่อยที่ใช้ค้นหาและส่งให้โมเดล">
                Chunk ({doc.data.chunks.length})
              </SectionTitle>
              <ol className="space-y-3">
                {doc.data.chunks.map((c) => (
                  <li key={c.id} className="rounded-xl border border-line bg-subtle/60 p-3">
                    <p className="mb-1 text-xs font-medium text-ink-3">chunk #{c.chunk_index}</p>
                    <p className="text-sm whitespace-pre-line text-ink-2">{c.content}</p>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </>
      )}
    </>
  );
}
