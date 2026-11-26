import type { OrderSummary } from "@cs/shared";
import { useId, type ReactNode, type SelectHTMLAttributes } from "react";

export function SelectField({ label, children, ...rest }: { label: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-ink-3">
        {label}
      </label>
      <select id={id} className="field h-10 py-0 pr-8" {...rest}>
        {children}
      </select>
    </div>
  );
}

export function OrderOptions({ orders, includeShared }: { orders: OrderSummary[] | undefined; includeShared?: boolean }) {
  return (
    <>
      <option value="">ทั้งหมด</option>
      {includeShared ? <option value="shared">ข้อมูลกลาง (ไม่ผูกกับคำสั่งซื้อ)</option> : null}
      {(orders ?? []).map((o) => (
        <option key={o.id} value={o.id}>
          {o.id} · {o.status_label}
        </option>
      ))}
    </>
  );
}
