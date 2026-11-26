import { Link } from "react-router";
import { PageHeader } from "../components/ui/PageHeader";
import { EmptyState } from "../components/ui/States";

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="ไม่พบหน้านี้" />
      <div className="card">
        <EmptyState title="ลิงก์อาจผิด หรือหน้านี้ถูกย้ายแล้ว">
          <Link to="/" className="font-medium text-accent-ink hover:underline">
            กลับไปหน้าตอบลูกค้า
          </Link>
        </EmptyState>
      </div>
    </>
  );
}
