import type { SourceType } from "@cs/shared";
import { useEffect, useId, useState } from "react";
import { Link } from "react-router";
import { Badge } from "../../components/ui/Badge";
import { OrderOptions, SelectField } from "../../components/ui/Fields";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { SkeletonRows } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, Td, Th } from "../../components/ui/Table";
import { DocumentIcon, SearchIcon } from "../../components/ui/icons";
import { useDocuments, useOrders } from "../../hooks/queries";
import { useSearchState } from "../../hooks/useSearchState";
import { formatDateTime, formatNumber } from "../../lib/format";
import { SOURCE_TYPES, SOURCE_TYPE_LABEL } from "../../lib/labels";

const PAGE_SIZE = 20;

export function DocumentsPage() {
  const search = useSearchState();
  const orders = useOrders();
  const searchId = useId();
  const sourceType = search.get("type") as SourceType | "";
  const orderId = search.get("order");
  const q = search.get("q");
  const [draft, setDraft] = useState(q);

  // Debounce the title search so typing does not fire a request per key.
  useEffect(() => {
    if (draft.trim() === q) return;
    const timer = setTimeout(() => search.set({ q: draft.trim() || null, page: null }), 300);
    return () => clearTimeout(timer);
  }, [draft, q, search]);

  const docs = useDocuments({
    source_type: sourceType || undefined,
    order_id: orderId || undefined,
    q: q || undefined,
    page: search.page,
    page_size: PAGE_SIZE,
  });

  const filtered = Boolean(sourceType || orderId || q);

  return (
    <>
      <PageHeader
        title="เอกสาร"
        description="ทุกอย่างที่ระบบใช้ตอบ: นโยบายร้าน FAQ ข้อมูลสินค้า Q&A จากแชทที่อนุมัติแล้ว และข้อมูลคำสั่งซื้อตัวอย่าง (ไม่ถูกค้น ใช้เมื่อเลือกคำสั่งซื้อนั้น) แต่ละเอกสารถูกตัดเป็น chunk (ข้อความชิ้นย่อย) เพื่อใช้ค้นหา"
      />

      <div className="card">
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr]">
          <SelectField label="ประเภท" value={sourceType} onChange={(e) => search.set({ type: e.target.value || null, page: null })}>
            <option value="">ทุกประเภท</option>
            {SOURCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {SOURCE_TYPE_LABEL[t]}
              </option>
            ))}
          </SelectField>
          <SelectField label="คำสั่งซื้อ" value={orderId} onChange={(e) => search.set({ order: e.target.value || null, page: null })}>
            <OrderOptions orders={orders.data} includeShared />
          </SelectField>
          <div className="sm:col-span-2 lg:col-span-1">
            <label htmlFor={searchId} className="mb-1 block text-xs font-medium text-ink-3">
              ค้นหาจากชื่อเอกสาร
            </label>
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
              <input
                id={searchId}
                type="search"
                className="field h-10 pl-9"
                placeholder="เช่น ลาป่วย"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="p-4">
          {docs.isPending ? (
            <SkeletonRows rows={8} />
          ) : docs.isError ? (
            <ErrorState error={docs.error} onRetry={() => void docs.refetch()} />
          ) : docs.data.items.length === 0 ? (
            <EmptyState title={filtered ? "ไม่พบเอกสารที่ตรงกับตัวกรอง" : "ยังไม่มีเอกสาร"} icon={<DocumentIcon className="size-5" />}>
              {filtered ? "ลองเปลี่ยนประเภท คำสั่งซื้อ หรือคำค้นหา" : "รันคำสั่ง seed เพื่อนำเข้าข้อมูล"}
            </EmptyState>
          ) : (
            <div className={docs.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}>
              <DataTable label="รายการเอกสาร">
                <thead>
                  <tr>
                    <Th>ชื่อเอกสาร</Th>
                    <Th>ประเภท</Th>
                    <Th>คำสั่งซื้อ</Th>
                    <Th className="text-right">chunk</Th>
                    <Th>อัปเดต</Th>
                  </tr>
                </thead>
                <tbody>
                  {docs.data.items.map((d) => (
                    <tr key={d.id} className="hover:bg-subtle/60">
                      <Td className="min-w-[16rem]">
                        <Link to={`/admin/documents/${d.id}`} className="font-medium text-ink hover:text-accent-ink hover:underline">
                          {d.title}
                        </Link>
                        <span className="block font-mono text-xs break-all text-ink-3">{d.source_ref}</span>
                      </Td>
                      <Td>
                        <Badge tone={d.source_type === "manual" ? "accent" : "neutral"}>{SOURCE_TYPE_LABEL[d.source_type]}</Badge>
                      </Td>
                      <Td className="whitespace-nowrap">{d.order_id === null ? "ข้อมูลกลาง" : <span className="font-mono">{d.order_id}</span>}</Td>
                      <Td className="text-right tabular-nums">{formatNumber(d.chunk_count)}</Td>
                      <Td className="whitespace-nowrap">{formatDateTime(d.updated_at)}</Td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
              <Pagination page={docs.data.page} pageSize={docs.data.page_size} total={docs.data.total} onPage={(page) => search.set({ page })} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
